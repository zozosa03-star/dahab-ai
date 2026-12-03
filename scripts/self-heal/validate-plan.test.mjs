import test from 'node:test';
import assert from 'node:assert/strict';
import { validateRepairPlan } from './validate-plan.mjs';

const validChange = {
  path: 'src/example.js',
  action: 'modify',
  rationale: 'Fix a reproducible null check.',
  patch: 'if (value == null) return null;'
};

test('accepts a small, non-destructive repair proposal', () => {
  const result = validateRepairPlan({ summary: 'Fix null handling', changes: [validChange] });
  assert.equal(result.ok, true);
  assert.equal(result.changeCount, 1);
});

test('rejects traversal, absolute and non-normalized paths', () => {
  for (const filePath of ['../outside.js', '/etc/passwd', 'src/../secret.js', '.git/config']) {
    const result = validateRepairPlan({
      summary: 'Unsafe path test',
      changes: [{ ...validChange, path: filePath }]
    });
    assert.equal(result.ok, false, filePath);
  }
});

test('rejects protected workflow, credentials, migrations and deployment config', () => {
  for (const filePath of [
    '.github/workflows/verify.yml',
    'worker/wrangler.toml',
    'worker/migrations/0002.sql',
    '.env.production',
    'credentials/token.txt'
  ]) {
    const result = validateRepairPlan({
      summary: 'Protected path test',
      changes: [{ ...validChange, path: filePath }]
    });
    assert.equal(result.ok, false, filePath);
  }
});

test('rejects deletion actions and destructive SQL or shell operations', () => {
  for (const [action, patch] of [
    ['delete', 'remove file'],
    ['modify', 'DROP TABLE projects;'],
    ['modify', 'rm -rf /'],
    ['modify', 'wrangler secret put OWNER_PASSWORD']
  ]) {
    const result = validateRepairPlan({
      summary: 'Destructive operation test',
      changes: [{ ...validChange, action, patch }]
    });
    assert.equal(result.ok, false);
  }
});

test('rejects duplicate targets and oversized plans', () => {
  const duplicate = validateRepairPlan({
    summary: 'Duplicate',
    changes: [validChange, { ...validChange }]
  });
  assert.equal(duplicate.ok, false);

  const oversized = validateRepairPlan({
    summary: 'Too many',
    changes: Array.from({ length: 21 }, (_, index) => ({ ...validChange, path: `src/file-${index}.js` }))
  });
  assert.equal(oversized.ok, false);
});

test('requires a bounded rationale and patch', () => {
  const result = validateRepairPlan({
    summary: 'Missing rationale',
    changes: [{ ...validChange, rationale: '', patch: 'x'.repeat(30001) }]
  });
  assert.equal(result.ok, false);
});
