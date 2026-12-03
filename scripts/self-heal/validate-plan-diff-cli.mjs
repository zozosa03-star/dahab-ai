import { pathToFileURL } from 'node:url';
import { validatePlanUnifiedDiffs } from './validate-plan-diff.mjs';

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let input = '';
  for await (const chunk of process.stdin) {
    input += chunk;
    if (input.length > 700000) {
      process.stderr.write('Input exceeds the 700000 character limit.\n');
      process.exitCode = 2;
      break;
    }
  }

  if (!process.exitCode) {
    try {
      const result = validatePlanUnifiedDiffs(JSON.parse(input));
      process.stdout.write(JSON.stringify(result, null, 2) + '\n');
      if (!result.ok) process.exitCode = 1;
    } catch {
      process.stderr.write('Input must be a valid repair-plan JSON object.\n');
      process.exitCode = 2;
    }
  }
}
