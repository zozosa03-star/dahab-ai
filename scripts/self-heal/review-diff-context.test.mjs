import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { reviewDiffContext } from './review-diff-context.mjs';

const makePlan = (patch, filePath = 'src/app.js', action = 'modify') => ({
  summary: 'Verify a proposed source patch against the checkout',
  changes: [{ path: filePath, action, rationale: 'Check the baseline before any future application.', patch }]
});
const patch = (header, rows) => ['--- a/src/app.js', '+++ b/src/app.js', header, ...rows].join('\n');
const modifyPatch = (oldLine = 'const count = 1;', newLine = 'const count = 2;') =>
  patch('@@ -1,2 +1,2 @@', [' export const ready = true;', '-' + oldLine, '+' + newLine]);

async function fixture(contents = 'export const ready = true;\nconst count = 1;\n') {
  const root = await mkdtemp(path.join(os.tmpdir(), 'dahab-diff-context-'));
  await mkdir(path.join(root, 'src'));
  await writeFile(path.join(root, 'src/app.js'), contents);
  return root;
}

test('accepts a patch when context and deleted lines match the baseline', async () => {
  const root = await fixture();
  try {
    const result = await reviewDiffContext(makePlan(modifyPatch()), { root });
    assert.equal(result.status, 'review_required');
    assert.equal(result.comparisons[0].matchesContext, true);
    assert.match(result.comparisons[0].currentSha256, /^[a-f0-9]{64}$/);
    assert.equal(result.executed, false);
    assert.equal(result.deployed, false);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('blocks a patch whose deleted line does not match the baseline', async () => {
  const root = await fixture();
  try {
    const result = await reviewDiffContext(makePlan(modifyPatch('const count = 99;')), { root });
    assert.equal(result.status, 'blocked');
    assert.equal(result.comparisons[0].reason, 'context_mismatch');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('blocks hunks outside the baseline and invalid source ranges', async () => {
  const root = await fixture();
  try {
    const result = await reviewDiffContext(makePlan(modifyPatch().replace('@@ -1,2 +1,2 @@', '@@ -20,2 +20,2 @@')), { root });
    assert.equal(result.status, 'blocked');
    assert.equal(result.comparisons[0].reason, 'hunk_outside_baseline');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('accepts an add patch only when the target is absent and starts from an empty baseline', async () => {
  const root = await fixture();
  try {
    const addPatch = ['--- /dev/null', '+++ b/src/new.js', '@@ -0,0 +1,1 @@', '+export const fresh = true;'].join('\n');
    const result = await reviewDiffContext(makePlan(addPatch, 'src/new.js', 'add'), { root });
    assert.equal(result.status, 'review_required');
    assert.equal(result.comparisons[0].matchesContext, true);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('blocks an add patch if its target already exists', async () => {
  const root = await fixture();
  try {
    await writeFile(path.join(root, 'src/new.js'), 'occupied');
    const addPatch = ['--- /dev/null', '+++ b/src/new.js', '@@ -0,0 +1,1 @@', '+export const fresh = true;'].join('\n');
    const result = await reviewDiffContext(makePlan(addPatch, 'src/new.js', 'add'), { root });
    assert.equal(result.status, 'blocked');
    assert.equal(result.comparisons[0].reason, 'add_target_already_exists');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('accepts a correctly marked baseline with no final newline', async () => {
  const root = await fixture('const count = 1;');
  try {
    const diff = patch('@@ -1 +1 @@', ['-const count = 1;', '\\ No newline at end of file', '+const count = 2;']);
    const result = await reviewDiffContext(makePlan(diff), { root });
    assert.equal(result.status, 'review_required');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('blocks a missing no-newline marker for a baseline without final newline', async () => {
  const root = await fixture('const count = 1;');
  try {
    const diff = patch('@@ -1 +1 @@', ['-const count = 1;', '+const count = 2;']);
    const result = await reviewDiffContext(makePlan(diff), { root });
    assert.equal(result.comparisons[0].reason, 'missing_no_newline_marker');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('blocks an incorrect no-newline marker for a baseline with final newline', async () => {
  const root = await fixture('const count = 1;\n');
  try {
    const diff = patch('@@ -1 +1 @@', ['-const count = 1;', '\\ No newline at end of file', '+const count = 2;']);
    const result = await reviewDiffContext(makePlan(diff), { root });
    assert.equal(result.comparisons[0].reason, 'no_newline_marker_mismatch');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('blocks CRLF files explicitly instead of normalizing line endings', async () => {
  const root = await fixture('const count = 1;\r\n');
  try {
    const result = await reviewDiffContext(makePlan(patch('@@ -1 +1 @@', ['-const count = 1;', '+const count = 2;'])), { root });
    assert.equal(result.comparisons[0].reason, 'crlf_or_carriage_return_not_supported');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('blocks invalid UTF-8 rather than silently replacing bytes', async () => {
  const root = await fixture();
  try {
    await writeFile(path.join(root, 'src/app.js'), Buffer.from([0xc3, 0x28]));
    const result = await reviewDiffContext(makePlan(patch('@@ -1 +1 @@', ['-�(', '+valid'])), { root });
    assert.equal(result.comparisons[0].reason, 'invalid_utf8_target');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('does not modify repository files during context review', async () => {
  const root = await fixture();
  try {
    const target = path.join(root, 'src/app.js');
    const before = await readFile(target);
    await reviewDiffContext(makePlan(modifyPatch()), { root });
    assert.deepEqual(await readFile(target), before);
  } finally { await rm(root, { recursive: true, force: true }); }
});
