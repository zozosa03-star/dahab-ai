import test from 'node:test';
import assert from 'node:assert/strict';
import { parseUnifiedDiff } from './parse-unified-diff.mjs';

const modify = [
  '--- a/src/app.js',
  '+++ b/src/app.js',
  '@@ -1,2 +1,2 @@',
  ' const ready = true;',
  '-const oldValue = 1;',
  '+const newValue = 2;'
].join('\\n');

test('accepts a valid single-file modify diff and reports hunk metadata', () => {
  const result = parseUnifiedDiff(modify, { expectedPath: 'src/app.js', action: 'modify' });
  assert.equal(result.ok, true);
  assert.equal(result.hunkCount, 1);
  assert.equal(result.applied, false);
});

test('accepts a valid add diff using /dev/null', () => {
  const patch = ['--- /dev/null', '+++ b/src/new.js', '@@ -0,0 +1,1 @@', '+export const value = 1;'].join('\\n');
  assert.equal(parseUnifiedDiff(patch, { expectedPath: 'src/new.js', action: 'add' }).ok, true);
});

test('rejects path traversal, absolute paths, and target mismatches', () => {
  for (const target of ['../outside.js', '/tmp/outside.js', 'src/other.js']) {
    const patch = modify.replaceAll('src/app.js', target);
    assert.equal(parseUnifiedDiff(patch, { expectedPath: 'src/app.js', action: 'modify' }).ok, false);
  }
});

test('rejects git metadata, renames, binary patches, and mode changes', () => {
  for (const metadata of [
    'diff --git a/src/app.js b/src/app.js',
    'rename from src/app.js',
    'GIT binary patch',
    'old mode 100644'
  ]) {
    assert.equal(parseUnifiedDiff(metadata + '\\n' + modify, { expectedPath: 'src/app.js', action: 'modify' }).ok, false);
  }
});

test('rejects malformed or incomplete hunk ranges and content', () => {
  const bad = [
    modify.replace('@@ -1,2 +1,2 @@', '@@ -1,3 +1,2 @@'),
    modify.replace('+const newValue = 2;', '?const newValue = 2;'),
    modify.replace('@@ -1,2 +1,2 @@', '@@ -1,2 +1,2 @@\\n@@ -2,1 +2,1 @@'),
    modify.replace(' const ready = true;\\n', '')
  ];
  for (const patch of bad) {
    assert.equal(parseUnifiedDiff(patch, { expectedPath: 'src/app.js', action: 'modify' }).ok, false);
  }
});

test('requires add and modify header semantics to match the requested action', () => {
  assert.equal(parseUnifiedDiff(modify, { expectedPath: 'src/app.js', action: 'add' }).ok, false);
  assert.equal(parseUnifiedDiff(modify, { expectedPath: 'src/app.js', action: 'modify' }).ok, true);
});
