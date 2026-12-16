// Node 22+. Read-only. Only the fixed public prices URL is requested.
import { mailingLink } from './client.mjs';

try {
  const result = await mailingLink(...process.argv.slice(2));
  console.log(JSON.stringify(result));
} catch {
  console.error('Could not confirm a live choice. Use node examples/mailing-link.mjs <text|pdf> <standard|tracking|signature>.');
  process.exitCode = 1;
}
