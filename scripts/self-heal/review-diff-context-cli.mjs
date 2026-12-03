import { pathToFileURL } from 'node:url';
import { reviewDiffContext } from './review-diff-context.mjs';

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
      const result = await reviewDiffContext(JSON.parse(input), { root: process.argv[2] || process.cwd() });
      process.stdout.write(JSON.stringify(result, null, 2) + '\n');
      if (result.status !== 'review_required') process.exitCode = 1;
    } catch {
      process.stderr.write('Input must be valid repair-plan JSON and the checkout must be readable.\n');
      process.exitCode = 2;
    }
  }
}
