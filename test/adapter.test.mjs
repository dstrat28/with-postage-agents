import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { agent } from '../src/agent.mjs';

const base = 'https://postage.example';
const context = {
  base, mode: 'sandbox', price: service => ({ first_class: 400, certified: 1000, certified_receipt: 1300 })[service]
};
const registry = JSON.parse(await readFile(new URL('../server.json', import.meta.url)));
const sample = JSON.parse(await readFile(new URL('../examples/letter.json', import.meta.url)));
const limited = '/mcp/read-only';
const full = '/mcp';
const lookups = ['get_mailing_options', 'get_letter_template'];
const all = [...lookups, 'create_mail_draft', 'get_mail_status'];
const protocolVersion = '2025-11-25';

async function rpc(path, method, params, env = context) {
  const request = new Request(base + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })
  });
  return (await agent(request, env)).json();
}
const call = (path, name, args, env) => rpc(path, 'tools/call', { name, arguments: args }, env);

test('registry, handshake and two distinct tool lists agree', async () => {
  for (const path of [full, limited]) {
    const { result } = await rpc(path, 'initialize', { protocolVersion, capabilities: {} });
    assert.equal(result.serverInfo.version, registry.version);
    assert.deepEqual(result.serverInfo.icons, registry.icons);
    assert.equal(result.serverInfo.name, path === full ? 'with-postage' : 'with-postage-read-only');
    const { result: { tools } } = await rpc(path, 'tools/list', {});
    assert.deepEqual(tools.map(t => t.name), path === full ? all : lookups);
  }
  assert.equal(registry.remotes[0].url, 'https://withpostage.com/mcp');
});

test('clients that expect a single schema type can still distinguish null from a missing value', async () => {
  const { result: { tools } } = await rpc(full, 'tools/list', {});
  const fields = name => tools.find(tool => tool.name === name).outputSchema.properties;
  const service = fields('get_mailing_options').services.items;
  assert.ok(service.required.includes('priceCents'));
  assert.deepEqual(service.properties.priceCents.anyOf, [{ type: 'integer' }, { type: 'null' }]);
  const status = fields('get_mail_status');
  assert.deepEqual(status.trackingNumber.anyOf, [{ type: 'string' }, { type: 'null' }]);
  assert.match(status.trackingNumber.description, /Certified Mail.*null.*same order later/);
  assert.match(status.trackingUrl.description, /USPS link.*mailing.*number/);
  for (const field of ['trackingUrl', 'returnReceiptUrl']) {
    assert.deepEqual(status[field].anyOf, [{ type: 'string', format: 'uri' }, { type: 'null' }]);
  }
});

test('the live draft workflow and skill distinguish browser checkout from review access', async () => {
  const skill = await readFile(new URL('../skills/with-postage/SKILL.md', import.meta.url), 'utf8');
  const live = { ...context, mode: 'live' };
  for (const path of [limited, full]) {
    for (const config of [context, live]) {
      const { result: { structuredContent: quote } } = await call(path, 'get_mailing_options', {}, config);
      const { workflow } = quote;
      assert.equal(workflow.browserCheckoutStartHours, path === full && config === live ? 20 : undefined);
      assert.equal(workflow.unpaidReviewHours, path === full ? 48 : undefined);
      assert.equal(workflow.agentCanPay, false);
      assert.equal(workflow.agentCanSend, false);
    }
  }
  assert.match(skill, /start browser checkout within 20 hours/);
  assert.match(skill, /unpaid review link lasts \*\*48 hours/);
  assert.match(skill, /payment may have started, check the existing order/);
  assert.match(skill, /Stop before checkout/);
  assert.match(skill, /request the signature record from USPS using the tracking number/);
});

test('both endpoints give the same sample prices, editor links and templates', async () => {
  for (const path of [limited, full]) {
    const { result: { structuredContent: quote } } = await call(path, 'get_mailing_options', {});
    assert.equal(quote.mode, 'sandbox');
    assert.equal(quote.links.mcp, base + path);
    assert.equal(quote.workflow.accountRequired, false);
    assert.equal(quote.workflow.minimumDepositCents, 0);
    assert.equal(quote.workflow.subscriptionRequired, false);
    assert.equal(quote.workflow.agentCanCreateDraft, path === full);
    assert.equal(quote.workflow.agentCanReadStatus, path === full);
    assert.equal(quote.workflow.agentCanPay, false);
    assert.equal(quote.workflow.agentCanSend, false);
    assert.equal(quote.workflow.webEditor.textPreviewOnDevice, true);
    assert.equal(quote.workflow.humanCheckoutRequired, true);
    assert.deepEqual(quote.services.map(s => s.priceCents), [400, 1000, 1300]);
    assert.equal(quote.services[2].uploadUrl, base + '/send?source=upload&service=certified_receipt');
    const { result: { structuredContent: list } } = await call(path, 'get_letter_template', {});
    assert.ok(list.templates.some(t => t.id === 'cancel-service'));
    for (const { id } of list.templates) {
      const result = await call(path, 'get_letter_template', { id });
      const [entry] = result.result.structuredContent.templates;
      assert.equal(entry.editorUrl, base + '/send?template=' + id);
      assert.ok(entry.body && entry.fields.length);
    }
  }
});

test('authorized status keeps a pending number distinct from an available USPS link', async () => {
  const key = { id: 'fictional', token: 'fictional-secret' };
  for (const trackingNumber of [null, '9407000000000000000000']) {
    const trackingUrl = trackingNumber && 'https://tools.usps.com/go/TrackConfirmAction?tLabels=' + trackingNumber;
    const order = { id: key.id, service: 'certified', status: 'mailed', trackingNumber, trackingUrl };
    const env = { ...context, status: async (id, token) => {
      assert.deepEqual({ id, token }, key);
      return { ...order, token, recipient: 'omit' };
    }};
    const { result } = await call(full, 'get_mail_status', key, env);
    assert.deepEqual(result.structuredContent, order);
    assert.deepEqual(JSON.parse(result.content[0].text), order);
  }
});

test('the read-only connection rejects drafts, status and unexpected fields', async () => {
  const calls = [];
  const env = { ...context, create: () => calls.push('create'), status: () => calls.push('status') };
  for (const [name, args] of [['create_mail_draft', sample], ['get_mail_status', { id: 'sample', token: 'fictional' }]]) {
    const { error } = await call(limited, name, args, env);
    assert.equal(error.code, -32602);
  }
  for (const name of lookups) {
    const { result } = await call(limited, name, { unexpected: 'private-marker' }, env);
    assert.equal(result.isError, true);
    assert.ok(!JSON.stringify(result).includes('private-marker'));
  }
  assert.deepEqual(calls, []);
});

test('only the full connection can pass a valid draft to an injected handler', async () => {
  let drafts = 0;
  const env = { ...context, create: async input => {
    assert.deepEqual(input, sample);
    drafts++;
    return { id: 'fictional', status: 'draft', mode: 'sandbox', internalNote: 'omit' };
  }};
  const { result } = await call(full, 'create_mail_draft', sample, env);
  assert.equal(drafts, 1);
  assert.deepEqual(result.structuredContent, { id: 'fictional', status: 'draft', mode: 'sandbox' });
});

test('both Copilot configurations list exactly the tools advertised by their endpoint', async () => {
  for (const path of [full, limited]) {
    const suffix = path === limited ? '-read-only' : '';
    const file = new URL('../config/copilot' + suffix + '.json', import.meta.url);
    const config = JSON.parse(await readFile(file, 'utf8'));
    const { result: { tools } } = await rpc(path, 'tools/list', {});
    assert.deepEqual(config, {
      mcpServers: {
        ['with-postage' + suffix]: { type: 'http', url: 'https://withpostage.com' + path, tools: tools.map(t => t.name) }
      }
    });
  }
});
