// Node 22+. Read-only. Only the fixed public prices URL is requested.
import { compareMailingLinks, mailingLink } from './client.mjs';

try {
  const args = process.argv.slice(2);
  const result = args.length === 2 && args[1] === 'compare'
    ? await compareMailingLinks(args[0])
    : await mailingLink(...args);
  console.log(JSON.stringify(result));
} catch {
  console.error('Could not confirm a live choice. Use node examples/mailing-link.mjs <text|pdf> <compare|standard|tracking|signature>.');
  process.exitCode = 1;
}
