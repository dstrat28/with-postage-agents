import test from 'node:test';
import assert from 'node:assert/strict';
import { checkPageCosts, getPageCosts } from '../examples/page-costs.mjs';

const services = ['first_class', 'certified', 'certified_receipt'];
const rates = price => Object.fromEntries(services.map(key => [key, price]));
const provider = (name, five, day) => ({
  name, onePageCents: rates(200), fivePageCents: rates(five), checkedOn: '2026-12-' + day,
  sources: [{ url: 'https://example.org/rates' }], minimumDepositCents: 500,
});
const fixture = () => ({
  publisher: 'With Postage', currency: 'USD',
  providers: [provider('With Postage', 200, 14), provider('A', 200, 15),
    provider('B', 301, 16), provider('C', null, 17)],
  pageCostComparison: {
    url: 'https://withpostage.com/compare#page-costs', providerCount: 2,
    checkedFrom: '2026-12-15', checkedThrough: '2026-12-16',
    byService: Object.fromEntries(services.map(s => [s, {
      providerCount: 2, unchangedCount: 1, medianChangeCents: 50.5,
      minimumChangeCents: 0, maximumChangeCents: 101,
    }])),
  },
});

test('matched prices preserve half cents, ignore deposits and skip publisher and missing prices', () => {
  const result = checkPageCosts(fixture(), 'certified');
  assert.equal(result.byService.certified.medianChangeCents, 50.5);
  assert.equal(result.byService.first_class.pairs, undefined);
  assert.deepEqual(result.byService.certified.pairs.map(p => [p.provider, p.changeCents]),
    [['A', 0], ['B', 101]]);
});

test('disagreement or malformed data stops the comparison', () => {
  for (const change of [
    data => { data.pageCostComparison.byService.certified.medianChangeCents++; },
    data => { data.providers[1].fivePageCents.certified = 0; },
    data => { data.providers[1].name = 'B'; },
    data => { data.providers[2].checkedOn = '2026-12-17'; },
    data => { data.providers[1].sources[0].url = 'http://example.org'; },
    data => { data.currency = 'CAD'; },
  ]) {
    const data = fixture();
    change(data);
    assert.throws(() => checkPageCosts(data));
  }
});

test('one fixed read, no forwarding of command arguments or fetching other sites', async t => {
  const fake = t.mock.method(globalThis, 'fetch', async () => Response.json(fixture()));
  await assert.rejects(getPageCosts('private.pdf'));
  await assert.rejects(getPageCosts('certified', 'other'));
  assert.equal(fake.mock.callCount(), 0);
  assert.equal((await getPageCosts('first_class')).providerCount, 2);
  assert.equal(fake.mock.callCount(), 1);
  const [url, opts] = fake.mock.calls[0].arguments;
  assert.equal(url, 'https://withpostage.com/compare.json');
  assert.equal(opts.redirect, 'error');
  assert.equal(opts.body, undefined);
  assert.equal(opts.method ?? 'GET', 'GET');
});
