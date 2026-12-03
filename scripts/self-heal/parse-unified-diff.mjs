const MAX_PATCH_LENGTH = 30000;

function fail(error) {
  return { ok: false, errors: [error] };
}

function safeDiffPath(value, side) {
  if (side === 'old' && value === '/dev/null') return value;
  const prefix = side === 'old' ? 'a/' : 'b/';
  if (!value.startsWith(prefix)) return null;
  const filePath = value.slice(2);
  if (!filePath || filePath.startsWith('/') || filePath.includes('\\') ||
      filePath.split('/').some((part) => !part || part === '.' || part === '..') ||
      /^[a-z]:/i.test(filePath) || filePath.includes('\0')) return null;
  return filePath;
}

/**
 * Strict, read-only parser for a single-file unified diff.
 * It validates structure and path identity only; it does not apply the patch.
 */
export function parseUnifiedDiff(diff, { expectedPath, action } = {}) {
  if (typeof diff !== 'string' || !diff.trim() || diff.length > MAX_PATCH_LENGTH) {
    return fail('Patch must be a non-empty unified diff of at most 30000 characters.');
  }
  if (typeof expectedPath !== 'string' || !expectedPath || safeDiffPath('b/' + expectedPath, 'new') !== expectedPath || !['add', 'modify'].includes(action)) {
    return fail('An expected relative path and add/modify action are required.');
  }
  if (diff.includes('\r')) return fail('Only LF line endings are supported.');
  const lines = diff.split('\n');
  if (lines.at(-1) === '') lines.pop();
  if (lines.some((line) => /^(?:diff --git|index |new file mode|deleted file mode|old mode|new mode|similarity index|rename from|rename to|copy from|copy to|GIT binary patch|Binary files )/.test(line))) {
    return fail('Git metadata, renames, mode changes, and binary patches are not permitted.');
  }
  if (lines.length < 3) return fail('Unified diff is incomplete.');
  const oldHeader = lines[0].startsWith('--- ') ? lines[0].slice(4).split('\t', 1)[0] : null;
  const newHeader = lines[1].startsWith('+++ ') ? lines[1].slice(4).split('\t', 1)[0] : null;
  if (oldHeader === null || newHeader === null) return fail('Patch must begin with --- and +++ file headers.');

  const oldPath = oldHeader === '/dev/null' ? '/dev/null' : safeDiffPath(oldHeader, 'old');
  const newPath = safeDiffPath(newHeader, 'new');
  if (oldPath === null || newPath === null) return fail('Absolute, traversal, malformed, or unsupported diff paths are blocked.');
  if (newPath !== expectedPath || (oldPath !== '/dev/null' && oldPath !== expectedPath)) {
    return fail('Diff file headers do not match the requested target path.');
  }
  if (action === 'add' && oldPath !== '/dev/null') {
    return fail('An add patch must use --- /dev/null and +++ b/<target>.');
  }
  if (action === 'modify' && oldPath !== expectedPath) {
    return fail('A modify patch must target the same existing file on both sides.');
  }

  const hunks = [];
  let index = 2;
  while (index < lines.length) {
    const match = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(?: .*)?$/.exec(lines[index]);
    if (!match) return fail(\`Unexpected content outside a hunk at line \${index + 1}.\`);
    const oldStart = Number(match[1]);
    const oldCount = match[2] === undefined ? 1 : Number(match[2]);
    const newStart = Number(match[3]);
    const newCount = match[4] === undefined ? 1 : Number(match[4]);
    if (![oldStart, oldCount, newStart, newCount].every(Number.isSafeInteger) ||
        (oldCount > 0 && oldStart < 1) || (newCount > 0 && newStart < 1)) {
      return fail('Hunk line ranges are invalid.');
    }

    index++;
    let seenOld = 0;
    let seenNew = 0;
    let hasChange = false;
    while (index < lines.length && !lines[index].startsWith('@@ ')) {
      const line = lines[index];
      if (line === '\\ No newline at end of file') {
        index++;
        continue;
      }
      if (line.startsWith(' ')) {
        seenOld++;
        seenNew++;
      } else if (line.startsWith('-')) {
        seenOld++;
        hasChange = true;
      } else if (line.startsWith('+')) {
        seenNew++;
        hasChange = true;
      } else {
        return fail(\`Invalid unified-diff hunk line at line \${index + 1}.\`);
      }
      if (seenOld > oldCount || seenNew > newCount) return fail('Hunk contains more lines than its declared ranges.');
      index++;
    }
    if (!hasChange || seenOld !== oldCount || seenNew !== newCount) {
      return fail('Hunk line counts do not match its header or contain no changes.');
    }
    const previous = hunks.at(-1);
    if (previous && (oldStart < previous.oldStart + previous.oldCount ||
        newStart < previous.newStart + previous.newCount)) {
      return fail('Hunks must be ordered and must not overlap.');
    }
    hunks.push({ oldStart, oldCount, newStart, newCount });
  }

  if (!hunks.length) return fail('Patch must contain at least one valid hunk.');
  return { ok: true, file: expectedPath, action, hunkCount: hunks.length, hunks, applied: false };
}
