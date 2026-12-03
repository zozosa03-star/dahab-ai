import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile, symlink } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { reviewRepairPlan } from './review-plan.mjs';

const proposal = (action = 'modify', filePath = 'src/app.js') => ({
  summary: 'Review a safe source change',
  changes: [{
    path: filePath,
    action,
    rationale: 'A bounded correction is proposed.',
    patch: 'Replace the incorrect branch with a safe condition.'
  }]
});

test('read-only review matches an existing file and reports its SHA-256', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'dahab-review-'));
  try {
    await mkdir(path.join(root, 'src'));
    await writeFile(path.join(root, 'src/app.js'), 'export const ready = true;');
    const result = await reviewRepairPlan(proposal(), { root });
    assert.equal(result.status, 'review_required');
    assert.equal(result.executed, false);
    assert.equal(result.deployed, false);
    assert.match(result.comparisons[0].currentSha256, /^[a-f0-9]{64}$/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('read-only review checks add and modify actions against actual existence', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'dahab-review-'));
  try {
    await mkdir(path.join(root, 'src'));
    const add = await reviewRepairPlan(proposal('add', 'src/new.js'), { root });
    assert.equal(add.status, 'review_required');
    const mismatch = await reviewRepairPlan(proposal('add', 'src/missing.js').changes[0] && {
      summary: 'Mismatch',
      changes: [{ ...proposal('add', 'src/new.js').changes[0], path: 'src/existing.js' }]
    }, { root });
    assert.equal(mismatch.status, 'review_required');
    await writeFile(path.join(root, 'src/existing.js'), 'already here');
    const conflict = await reviewRepairPlan(proposal('add', 'src/existing.js'), { root });
    assert.equal(conflict.status, 'blocked');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('review blocks missing targets, missing parent folders and symbolic links', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'dahab-review-'));
  try {
    await mkdir(path.join(root, 'src'));
    await symlink(path.join(root, 'src'), path.join(root, 'linked'));
    const missing = await reviewRepairPlan(proposal('modify', 'src/absent.js'), { root });
    assert.equal(missing.status, 'blocked');
    const parent = await reviewRepairPlan(proposal('add', 'new-folder/file.js'), { root });
    assert.equal(parent.status, 'blocked');
    const linked = await reviewRepairPlan(proposal('add', 'linked/file.js'), { root });
    assert.equal(linked.status, 'blocked');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('review rejects unsafe plans and never changes repository files', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'dahab-review-'));
  try {
    await mkdir(path.join(root, 'src'));
    const target = path.join(root, 'src/app.js');
    await writeFile(target, 'const unchanged = true;');
    const before = await readFile(target, 'utf8');
    const unsafe = proposal('modify', '../outside.js');
    const result = await reviewRepairPlan(unsafe, { root });
    assert.equal(result.status, 'blocked');
    assert.equal(await readFile(target, 'utf8'), before);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
