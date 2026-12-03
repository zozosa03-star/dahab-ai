import { createHash } from 'node:crypto';
import { lstat, readFile } from 'node:fs/promises';
import path from 'node:path';
import { validatePlanUnifiedDiffs } from './validate-plan-diff.mjs';

const MAX_FILE_BYTES = 1024 * 1024;

async function inspectTarget(root, relativePath) {
  const parts = relativePath.split('/');
  let current = root;
  for (let index = 0; index < parts.length; index++) {
    current = path.join(current, parts[index]);
    try {
      const info = await lstat(current);
      if (info.isSymbolicLink()) return { ok: false, reason: 'symlink_not_allowed' };
      if (index < parts.length - 1 && !info.isDirectory()) {
        return { ok: false, reason: 'parent_not_directory' };
      }
      if (index === parts.length - 1) {
        if (!info.isFile()) return { ok: false, reason: 'target_not_regular_file' };
        return { ok: true, exists: true, absolutePath: current };
      }
    } catch (error) {
      if (error.code !== 'ENOENT') return { ok: false, reason: 'filesystem_read_error' };
      if (index < parts.length - 1) return { ok: false, reason: 'parent_directory_missing' };
      return { ok: true, exists: false, absolutePath: current };
    }
  }
  return { ok: false, reason: 'invalid_path' };
}

function extractHunks(patch) {
  const lines = patch.split('\n');
  if (lines.at(-1) === '') lines.pop();
  const hunks = [];
  let index = 2;
  while (index < lines.length) {
    const header = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(?: .*)?$/.exec(lines[index]);
    if (!header) return { ok: false, reason: 'malformed_hunk_header' };
    const oldStart = Number(header[1]);
    const oldCount = header[2] === undefined ? 1 : Number(header[2]);
    index++;
    const oldLines = [];
    while (index < lines.length && !lines[index].startsWith('@@ ')) {
      const line = lines[index];
      if (line === '\\ No newline at end of file') {
        index++;
        continue;
      }
      if (line.startsWith(' ') || line.startsWith('-')) oldLines.push(line.slice(1));
      index++;
    }
    hunks.push({ oldStart, oldCount, oldLines });
  }
  return { ok: true, hunks };
}

function comparePatchToBaseline(patch, baseline) {
  const parsed = extractHunks(patch);
  if (!parsed.ok) return parsed;
  const sourceLines = baseline === '' ? [] : baseline.split('\n');
  if (sourceLines.length && sourceLines.at(-1) === '') sourceLines.pop();
  let previousEnd = 0;

  for (const [hunkIndex, hunk] of parsed.hunks.entries()) {
    const start = hunk.oldCount === 0 ? hunk.oldStart : hunk.oldStart - 1;
    if (start < previousEnd || start > sourceLines.length ||
        (hunk.oldCount > 0 && start + hunk.oldCount > sourceLines.length)) {
      return { ok: false, reason: 'hunk_outside_baseline', hunk: hunkIndex + 1 };
    }
    if (hunk.oldLines.length !== hunk.oldCount) {
      return { ok: false, reason: 'hunk_source_count_mismatch', hunk: hunkIndex + 1 };
    }
    for (let offset = 0; offset < hunk.oldLines.length; offset++) {
      const expected = sourceLines[start + offset];
      const actual = hunk.oldLines[offset];
      if (expected !== actual) {
        return {
          ok: false,
          reason: 'context_mismatch',
          hunk: hunkIndex + 1,
          sourceLine: start + offset + 1
        };
      }
    }
    previousEnd = start + hunk.oldCount;
  }
  return { ok: true, checkedHunks: parsed.hunks.length };
}

/**
 * Read-only check that each unified diff's old-side context/deletions match
 * the current checkout. No patch is applied and no repository file is written.
 */
export async function reviewDiffContext(plan, { root = process.cwd() } = {}) {
  const validation = validatePlanUnifiedDiffs(plan);
  if (!validation.ok) {
    return { status: 'blocked', executed: false, deployed: false, errors: validation.errors, comparisons: [] };
  }

  const repositoryRoot = path.resolve(root);
  try {
    const rootInfo = await lstat(repositoryRoot);
    if (!rootInfo.isDirectory() || rootInfo.isSymbolicLink()) {
      return { status: 'blocked', executed: false, deployed: false, errors: ['repository_root_not_directory'], comparisons: [] };
    }
  } catch {
    return { status: 'blocked', executed: false, deployed: false, errors: ['repository_root_unavailable'], comparisons: [] };
  }

  const comparisons = [];
  for (const change of plan.changes) {
    const target = await inspectTarget(repositoryRoot, change.path);
    if (!target.ok) {
      comparisons.push({ path: change.path, action: change.action, matchesContext: false, reason: target.reason });
      continue;
    }
    if (change.action === 'add' && target.exists) {
      comparisons.push({ path: change.path, action: change.action, matchesContext: false, reason: 'add_target_already_exists' });
      continue;
    }
    if (change.action === 'modify' && !target.exists) {
      comparisons.push({ path: change.path, action: change.action, matchesContext: false, reason: 'modify_target_missing' });
      continue;
    }

    let baseline = '';
    let currentSha256 = null;
    if (target.exists) {
      try {
        const contents = await readFile(target.absolutePath);
        if (contents.length > MAX_FILE_BYTES) {
          comparisons.push({ path: change.path, action: change.action, matchesContext: false, reason: 'target_file_too_large' });
          continue;
        }
        if (contents.includes(0)) {
          comparisons.push({ path: change.path, action: change.action, matchesContext: false, reason: 'binary_target_not_supported' });
          continue;
        }
        baseline = contents.toString('utf8');
        currentSha256 = createHash('sha256').update(contents).digest('hex');
      } catch {
        comparisons.push({ path: change.path, action: change.action, matchesContext: false, reason: 'file_read_failed' });
        continue;
      }
    }

    const compared = comparePatchToBaseline(change.patch, baseline);
    comparisons.push({
      path: change.path,
      action: change.action,
      matchesContext: compared.ok,
      checkedHunks: compared.checkedHunks ?? 0,
      currentSha256,
      reason: compared.ok ? 'diff_context_matches' : compared.reason,
      ...(compared.hunk ? { hunk: compared.hunk } : {}),
      ...(compared.sourceLine ? { sourceLine: compared.sourceLine } : {})
    });
  }

  const ok = comparisons.length === plan.changes.length && comparisons.every((item) => item.matchesContext);
  return {
    status: ok ? 'review_required' : 'blocked',
    executed: false,
    deployed: false,
    summary: plan.summary,
    comparisons,
    note: 'Read-only baseline/context verification only. It does not apply patches, run tests, or establish semantic safety.'
  };
}
