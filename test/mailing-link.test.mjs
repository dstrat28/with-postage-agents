import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareMailingLinks, mailingLink } from '../examples/client.mjs';

const origin = 'https://withpostage.com';
const rows = [
  ['standard', 'first_class', 347],
  ['tracking', 'certified', 1043],
  ['signature', 'certified_receipt', 1274]
];
function menu() {
  return {
    mode: 'live', currency: 'USD',
    limits: { maxPages: 5, maxPdfBytes: 3145728, maxBodyCharacters: 12000 },
    workflow: { humanCheckoutRequired: true, agentCanPay: false, agentCanSend: false, minimumDepositCents: 0 },
    services: rows.map(([proof, service, priceCents]) => ({
      service, priceCents, tracking: proof !== 'standard', electronicReturnReceipt: proof === 'signature',
      editorUrl: origin + '/send?service=' + service,
      uploadUrl: origin + '/send?source=upload&service=' + service
    })).reverse()
  };
}

test('all six choices return a confirmed amount and a blank public link without a draft', async t => {
  const stub = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, origin + '/agent-capabilities.json');
    assert.equal(options.body, undefined);
    assert.equal(options.method, undefined);
    assert.equal(options.headers, undefined);
    assert.equal(options.redirect, 'error');
    return Response.json(menu());
  });
  for (const [proof, service, priceCents] of rows) {
    for (const source of ['text', 'pdf']) {
      const link = await mailingLink(source, proof);
      assert.deepEqual(link, {
        service, priceCents, currency: 'USD', draftCreated: false, humanCheckoutRequired: true,
        url: origin + '/send?' + (source === 'pdf' ? 'source=upload&' : '') + 'service=' + service
      });
    }
  }
  assert.equal(stub.mock.callCount(), 6);
});

test('unrecognized intent, extra details, or a file path never trigger a request', async t => {
  const stub = t.mock.method(globalThis, 'fetch', () => assert.fail('Unexpected request'));
  for (const args of [[], ['file.pdf', 'tracking'], ['pdf', 'url'], ['text', 'constructor'],
    ['text', { proof: 'standard' }], ['text', 'standard', 'extra value']]) {
    await assert.rejects(mailingLink(...args), /Choose text or pdf/);
  }
  for (const args of [[], ['letter.pdf'], ['pdf', 'extra'], ['https://example.com/'], [{}], ['text', undefined]]) {
    await assert.rejects(compareMailingLinks(...args), /Choose text or pdf/);
  }
  assert.equal(stub.mock.callCount(), 0);
});

test('compare in one public GET, independent of service order, without requesting a document', async t => {
  const data = menu();
  const stub = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, origin + '/agent-capabilities.json');
    assert.equal(options.method, undefined);
    assert.equal(options.body, undefined);
    assert.equal(options.headers, undefined);
    assert.equal(options.redirect, 'error');
    return Response.json(data);
  });
  for (const source of ['text', 'pdf']) {
    assert.deepEqual(await compareMailingLinks(source), {
      mode: 'live', currency: 'USD', source, draftCreated: false, humanCheckoutRequired: true,
      limits: source === 'pdf' ? { maxPages: 5, maxPdfBytes: 3145728 } : { maxPages: 5, maxBodyCharacters: 12000 },
      minimumDepositCents: data.workflow.minimumDepositCents, receiptDifferenceCents: 231, unavailable: [],
      options: rows.map(([, service, priceCents]) => ({
        service, priceCents, url: origin + '/send?' + (source === 'pdf' ? 'source=upload&' : '') + 'service=' + service
      }))
    });
    data.workflow.minimumDepositCents = 1200;
  }
  assert.equal(stub.mock.callCount(), 2);
});

test('a null rate never becomes a free letter, stale link or invented difference', async t => {
  const data = menu();
  t.mock.method(globalThis, 'fetch', async () => Response.json(data));
  data.services[0].priceCents = null;
  const result = await compareMailingLinks('pdf');
  assert.deepEqual(result.unavailable, ['certified_receipt']);
  assert.equal(result.receiptDifferenceCents, null);
  assert.deepEqual(result.options.map(o => o.service), ['first_class', 'certified']);
  assert.ok(!JSON.stringify(result).includes('service=certified_receipt'));
  for (const option of data.services) option.priceCents = null;
  await assert.rejects(compareMailingLinks('text'));
});

test('comparison rejects incomplete terms and invalid limits', async t => {
  let data;
  t.mock.method(globalThis, 'fetch', async () => Response.json(data));
  for (const alter of [
    m => { delete m.workflow.minimumDepositCents; }, m => { m.workflow.minimumDepositCents = -1; },
    m => { m.workflow.minimumDepositCents = '0'; }, m => { delete m.workflow; },
    m => { m.workflow.agentCanSend = true; }, m => { m.workflow.agentCanPay = true; },
    m => { m.limits.maxPages = 0; }, m => { delete m.limits.maxPdfBytes; }, m => { delete m.limits; }
  ]) {
    data = menu();
    alter(data);
    await assert.rejects(compareMailingLinks('pdf'), /Could not verify/);
  }
});

test('do not suggest a different service or price if live data cannot be confirmed', async t => {
  let data;
  t.mock.method(globalThis, 'fetch', async () => Response.json(data));
  for (const alter of [
    m => { m.mode = 'sandbox'; }, m => { m.currency = 'EUR'; },
    m => { m.services.shift(); }, m => { m.services.push(m.services[0]); },
    m => { m.workflow.humanCheckoutRequired = false; },
    m => { m.services[0].priceCents = null; }, m => { m.services[0].priceCents = -1; },
    m => { m.services[0].tracking = false; }, m => { m.services[0].electronicReturnReceipt = false; },
    m => { m.services[0].uploadUrl += '&unexpected=1'; }
  ]) {
    data = menu();
    alter(data);
    await assert.rejects(mailingLink('pdf', 'signature'));
    if (data.services[0].priceCents !== null) await assert.rejects(compareMailingLinks('pdf'));
  }
});
