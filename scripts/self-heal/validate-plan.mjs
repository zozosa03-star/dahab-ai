import path from 'node:path';

const BLOCKED_PATHS = [
  /^\.github\/workflows\//i,
  /(^|\/)wrangler\.toml$/i,
  /(^|\/)(\.env|\.env\..*)$/i,
  /(^|\/)(secrets?|credentials?)\//i,
  /(^|\/)(migrations?)\//i,
  /(^|\/)(auth|authentication|security)\//i,
  /(^|\/)(package-lock\.json|pnpm-lock\.yaml|yarn\.lock)$/i
];

const FORBIDDEN_TEXT = [
  /\bDROP\s+(TABLE|DATABASE)\b/i,
  /\bTRUNCATE\b/i,
  /\bDELETE\s+FROM\b/i,
  /\bALTER\s+USER\b/i,
  /\bchmod\s+777\b/i,
  /\brm\s+-rf\b/i,
  /\bwrangler\s+secret\b/i,
  /\bgh\s+secret\b/i
];

function reject(message) {
  return { ok: false, errors: [message] };
}

export function validateRepairPlan(plan) {
  if (!plan || typeof plan !== 'object' || Array.isArray(plan)) return reject('Plan must be a JSON object.');
  if (typeof plan.summary !== 'string' || !plan.summary.trim() || plan.summary.length > 500) {
    return reject('Plan summary must be a non-empty string of at most 500 characters.');
  }
  if (!Array.isArray(plan.changes) || plan.changes.length < 1 || plan.changes.length > 20) {
    return reject('Plan must contain between 1 and 20 proposed changes.');
  }

  const errors = [];
  const seen = new Set();
  for (const [index, change] of plan.changes.entries()) {
    const label = `Change ${index + 1}`;
    if (!change || typeof change !== 'object' || Array.isArray(change)) {
      errors.push(`${label}: expected an object.`);
      continue;
    }
    if (typeof change.path !== 'string' || !change.path.trim() || change.path.includes('\\')) {
      errors.push(`${label}: path must be a non-empty POSIX relative path.`);
      continue;
    }
    const normalized = path.posix.normalize(change.path);
    if (path.posix.isAbsolute(change.path) || normalized === '..' || normalized.startsWith('../') ||
        normalized !== change.path || change.path.startsWith('.git/')) {
      errors.push(`${label}: unsafe or non-normalized path.`);
      continue;
    }
    if (seen.has(normalized)) errors.push(`${label}: duplicate path.`);
    seen.add(normalized);
    if (BLOCKED_PATHS.some((pattern) => pattern.test(normalized))) {
      errors.push(`${label}: protected path requires explicit human review.`);
    }
    if (!['add', 'modify'].includes(change.action)) {
      errors.push(`${label}: action must be add or modify; deletes are not permitted.`);
    }
    if (typeof change.rationale !== 'string' || !change.rationale.trim() || change.rationale.length > 1000) {
      errors.push(`${label}: rationale is required and must be at most 1000 characters.`);
    }
    if (typeof change.patch !== 'string' || !change.patch.trim() || change.patch.length > 30000) {
      errors.push(`${label}: patch must be a non-empty string of at most 30000 characters.`);
      continue;
    }
    if (FORBIDDEN_TEXT.some((pattern) => pattern.test(change.patch))) {
      errors.push(`${label}: patch contains a destructive or secret-management operation.`);
    }
  }
  return errors.length ? { ok: false, errors } : { ok: true, errors: [], changeCount: plan.changes.length };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  let input = '';
  for await (const chunk of process.stdin) input += chunk;
  try {
    const result = validateRepairPlan(JSON.parse(input));
    process.stdout.write(JSON.stringify(result, null, 2) + '\\n');
    if (!result.ok) process.exitCode = 1;
  } catch {
    process.stderr.write('Input must be valid JSON.\\n');
    process.exitCode = 2;
  }
}
