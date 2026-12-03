import { createHash } from 'node:crypto';
import { lstat, readFile } from 'node:fs/promises';
import path from 'node:path';
import { validateRepairPlan } from './validate-plan.mjs';

async function inspectPath(root, relativePath) {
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

/**
 * Read-only comparison of a proposed repair plan against the current checkout.
 * It never applies patches, writes files, or runs commands from the plan.
 */
export async function reviewRepairPlan(plan, { root = process.cwd() } = {}) {
  const validation = validateRepairPlan(plan);
  if (!validation.ok) {
    return { status: 'blocked', executed: false, deployed: false, errors: validation.errors, comparisons: [] };
  }

  const repositoryRoot = path.resolve(root);
  const comparisons = [];
  for (const change of plan.changes) {
    const target = await inspectPath(repositoryRoot, change.path);
    if (!target.ok) {
      comparisons.push({
        path: change.path,
        action: change.action,
        matchesRepository: false,
        reason: target.reason
      });
      continue;
    }

    const actionMatches = change.action === 'modify' ? target.exists : !target.exists;
    let currentSha256 = null;
    if (target.exists) {
      try {
        const contents = await readFile(target.absolutePath);
        if (contents.length > 1024 * 1024) {
          comparisons.push({
            path: change.path,
            action: change.action,
            matchesRepository: false,
            reason: 'target_file_too_large'
          });
          continue;
        }
        currentSha256 = createHash('sha256').update(contents).digest('hex');
      } catch {
        comparisons.push({
          path: change.path,
          action: change.action,
          matchesRepository: false,
          reason: 'file_read_failed'
        });
        continue;
      }
    }

    comparisons.push({
      path: change.path,
      action: change.action,
      targetExists: target.exists,
      actionMatches,
      matchesRepository: actionMatches,
      currentSha256,
      reason: actionMatches ? 'target_state_matches' : 'action_does_not_match_target_state'
    });
  }

  const ok = comparisons.length === plan.changes.length &&
    comparisons.every((item) => item.matchesRepository);
  return {
    status: ok ? 'review_required' : 'blocked',
    executed: false,
    deployed: false,
    summary: plan.summary,
    comparisons,
    note: 'This is a read-only path and file-state check. It does not prove patch correctness or safety and does not apply changes.'
  };
}

if (import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  let input = '';
  for await (const chunk of process.stdin) input += chunk;
  try {
    const plan = JSON.parse(input);
    const result = await reviewRepairPlan(plan);
    process.stdout.write(JSON.stringify(result, null, 2) + '\n');
    if (result.status !== 'review_required') process.exitCode = 1;
  } catch {
    process.stderr.write('Input must be valid JSON and the repository must be readable.\n');
    process.exitCode = 2;
  }
}
