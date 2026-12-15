// Node 22+. Only uses the public price and template connection.
// Does not read files, accept user input, create drafts or access orders.
import assert from 'node:assert/strict';

const endpoint = 'https://withpostage.com/mcp/read-only';
const protocol = '2025-11-25';
let id = 0;
async function rpc(method, params = {}) {
  const notification = method === 'notifications/initialized';
  const response = await fetch(endpoint, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15_000),
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      ...(method === 'initialize' ? {} : { 'MCP-Protocol-Version': protocol })
    },
    body: JSON.stringify({ jsonrpc: '2.0', ...(notification ? {} : { id: ++id }), method, params })
  });
  if (!response.ok) throw new Error('With Postage returned HTTP ' + response.status);
  if (notification) return;
  const message = await response.json();
  assert.equal(message.id, id);
  if (message.error || message.result?.isError) throw new Error('MCP request failed for ' + method);
  return message.result;
}

const init = await rpc('initialize', {
  protocolVersion: protocol, capabilities: {},
  clientInfo: { name: 'with-postage-example', version: '1.0.0' }
});
assert.equal(init.protocolVersion, protocol);
assert.equal(init.serverInfo.name, 'with-postage-read-only');
await rpc('notifications/initialized');
const { tools } = await rpc('tools/list');
assert.deepEqual(tools.map(t => t.name).sort(), ['get_letter_template', 'get_mailing_options']);
assert.ok(tools.every(t => t.annotations.readOnlyHint === true));
const prices = await rpc('tools/call', { name: 'get_mailing_options', arguments: {} });
const { mode, currency, services } = prices.structuredContent;
assert.equal(mode, 'live');
assert.equal(currency, 'USD');
for (const { name, priceCents } of services) {
  const price = Number.isSafeInteger(priceCents) && priceCents > 0
    ? '$' + (priceCents / 100).toFixed(2) : 'Unavailable';
  console.log(name, price);
}
const sample = await rpc('tools/call', {
  name: 'get_letter_template', arguments: { id: 'cancel-service' }
});
const [template] = sample.structuredContent.templates;
assert.equal(template.editorUrl, 'https://withpostage.com/send?template=cancel-service');
console.log(template.title, template.fields.join(', '));
console.log(template.editorUrl);
