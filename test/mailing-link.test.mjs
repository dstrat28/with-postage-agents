import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mailingLink } from '../examples/client.mjs';

const origin = 'https://withpostage.com';
const rows = [
  ['standard', 'first_class', 347],
  ['tracking', 'certified', 1043],
  ['signature', 'certified_receipt', 1274]
];
function menu() {
  return {
    mode: 'live', currency: 'USD', workflow: { humanCheckoutRequired: true },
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
  assert.equal(stub.mock.callCount(), 0);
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
  }
});
