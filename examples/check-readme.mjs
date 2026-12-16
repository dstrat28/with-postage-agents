// Run after changing rates or editor links. One public GET, no uploads.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { editorUrl, getMailingOptions } from './client.mjs';

const md = await readFile(new URL('../README.md', import.meta.url), 'utf8');
const { services, limits, workflow } = await getMailingOptions();
assert.equal(limits.maxPages, 5);
assert.equal(workflow.accountRequired, false);
assert.equal(workflow.apiKeyRequired, false);
assert.equal(workflow.minimumDepositCents, 0);
assert.equal(workflow.humanCheckoutRequired, true);
const rows = md.split(/\r?\n/).filter(line => line.startsWith('| ') && line.includes('[PDF]('));
assert.equal(rows.length, 3);
assert.deepEqual(services.map(s => s.service).sort(), ['certified', 'certified_receipt', 'first_class']);
for (const { service, name, priceCents, editorUrl: text, uploadUrl: pdf } of services) {
  assert.ok(Number.isSafeInteger(priceCents) && priceCents > 0, service + ' unavailable');
  assert.equal(text, editorUrl(service));
  assert.equal(pdf, editorUrl(service, 'upload'));
  const matches = rows.filter(row => row.includes('[Text](' + text + ')'));
  assert.equal(matches.length, 1, 'Check the text link for ' + service);
  const [, label, total, , links] = matches[0].split('|').map(cell => cell.trim());
  assert.equal(label.toLowerCase(), name.toLowerCase());
  assert.equal(total, '$' + (priceCents / 100).toFixed(2), 'Update the rate and date for ' + service);
  assert.equal(links, '[Text](' + text + ') · [PDF](' + pdf + ')');
}
console.log('README matches live prices, limits, approval and six blank editor URLs.');
