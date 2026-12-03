import test from 'node:test';
import assert from 'node:assert/strict';
import { validatePlanUnifiedDiffs } from './validate-plan-diff.mjs';

const validPlan = {
  summary: 'Update one source line safely',
  changes: [{
    path: 'src/app.js',
    action: 'modify',
    rationale: 'Correct the displayed value.',
    patch: [
      '--- a/src/app.js',
      '+++ b/src/app.js',
      '@@ -1,1 +1,1 @@',
      '-const value = 1;',
      '+const value = 2;'
    ].join('\n')
  }]
};

test('validates a complete plan containing a strict unified diff', () => {
  const result = validatePlanUnifiedDiffs(validPlan);
  assert.equal(result.ok, true);
  assert.equal(result.changeCount, 1);
  assert.equal(result.applied, false);
});

test('rejects legacy free-form patch text instead of treating it as executable', () => {
  const plan = structuredClone(validPlan);
  plan.changes[0].patch = 'Change the value to 2.';
  const result = validatePlanUnifiedDiffs(plan);
  assert.equal(result.ok, false);
  assert.match(result.errors[0], /Change 1/);
});

test('rejects a unified diff whose target differs from the plan path', () => {
  const plan = structuredClone(validPlan);
  plan.changes[0].patch = plan.changes[0].patch.replaceAll('src/app.js', 'src/other.js');
  assert.equal(validatePlanUnifiedDiffs(plan).ok, false);
});

test('validates every patch and reports all invalid changes', () => {
  const plan = structuredClone(validPlan);
  plan.changes.push({
    path: 'src/other.js',
    action: 'modify',
    rationale: 'Another proposed correction.',
    patch: 'not a diff'
  });
  const result = validatePlanUnifiedDiffs(plan);
  assert.equal(result.ok, false);
  assert.equal(result.patchResults.length, 2);
  assert.equal(result.errors.length, 1);
});
