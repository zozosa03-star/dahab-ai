import { validateRepairPlan } from './validate-plan.mjs';
import { parseUnifiedDiff } from './parse-unified-diff.mjs';

/**
 * Validate a complete repair plan and require every patch to be a strict,
 * single-file unified diff. This is validation only: no files are read or changed.
 */
export function validatePlanUnifiedDiffs(plan) {
  const base = validateRepairPlan(plan);
  if (!base.ok) return { ok: false, errors: base.errors, patchResults: [] };

  const patchResults = [];
  const errors = [];
  for (const [index, change] of plan.changes.entries()) {
    const result = parseUnifiedDiff(change.patch, {
      expectedPath: change.path,
      action: change.action
    });
    patchResults.push({ index, path: change.path, ...result });
    if (!result.ok) {
      for (const error of result.errors) errors.push(\`Change \${index + 1} (\${change.path}): \${error}\`);
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    changeCount: plan.changes.length,
    patchResults,
    applied: false
  };
}
