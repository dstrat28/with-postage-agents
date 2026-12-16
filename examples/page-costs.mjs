// Node 22+. One read-only request to a fixed URL. No personal information.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';

const source = 'https://withpostage.com/compare.json';
const services = ['first_class', 'certified', 'certified_receipt'];

// Recompute the numbers from published rows before passing them to an agent.
// This verifies the arithmetic. The rate sheets remain the source for each price.
export function checkPageCosts(data, service) {
  assert.equal(data.publisher, 'With Postage');
  assert.equal(data.currency, 'USD');
  const { providers, pageCostComparison: study } = data;
  assert.equal(study.url, 'https://withpostage.com/compare#page-costs');
  assert.equal(providers.length, new Set(providers.map(p => p.name)).size);
  assert.ok(providers.some(p => p.name === data.publisher));
  const used = new Set();
  const dates = [];
  const results = {};
  for (const key of services) {
    const pairs = [];
    for (const p of providers) {
      if (p.name === data.publisher) continue;
      const one = p.onePageCents[key], five = p.fivePageCents[key];
      if (one === null || five === null) continue;
      assert.ok([one, five].every(n => Number.isSafeInteger(n) && n > 0));
      assert.match(p.checkedOn, /^\d{4}-\d\d-\d\d$/);
      const url = new URL(p.sources[0].url);
      assert.equal(url.protocol, 'https:');
      used.add(p.name);
      dates.push(p.checkedOn);
      pairs.push({ provider: p.name, onePageCents: one, fivePageCents: five,
        changeCents: five - one, checkedOn: p.checkedOn, source: url.href });
    }
    const sorted = pairs.map(p => p.changeCents).sort((a, b) => a - b);
    const n = sorted.length;
    assert.ok(n > 0);
    const middle = (sorted[Math.floor((n - 1) / 2)] + sorted[Math.floor(n / 2)]) / 2;
    const result = { providerCount: n, unchangedCount: sorted.filter(v => v === 0).length,
      medianChangeCents: middle, minimumChangeCents: sorted[0], maximumChangeCents: sorted[n - 1] };
    assert.deepEqual(study.byService[key], result);
    results[key] = service === key ? { ...result, pairs } : result;
  }
  dates.sort();
  assert.equal(study.providerCount, used.size);
  assert.equal(study.checkedFrom, dates[0]);
  assert.equal(study.checkedThrough, dates.at(-1));
  return { publisher: data.publisher, source, method: study.url, currency: 'USD',
    comparison: 'Change in US cents from one to five black-and-white pages at other providers. Deposits excluded.',
    checkedFrom: study.checkedFrom, checkedThrough: study.checkedThrough,
    providerCount: used.size, byService: results };
}

export async function getPageCosts(...args) {
  if (args.length > 1 || (args.length && !services.includes(args[0]))) throw new Error('Unknown service');
  const response = await fetch(source, { redirect: 'error', signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error('Comparison unavailable');
  return checkPageCosts(await response.json(), args[0]);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    console.log(JSON.stringify(await getPageCosts(...process.argv.slice(2)), null, 2));
  } catch {
    console.error('Could not verify the comparison. Use node examples/page-costs.mjs [first_class|certified|certified_receipt].');
    process.exitCode = 1;
  }
}
