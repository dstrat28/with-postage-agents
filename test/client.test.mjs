import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { editorUrl, getLetterTemplate, getMailingOptions, prepareDraft, checkStatus } from '../examples/client.mjs';

const letter = JSON.parse(await readFile(new URL('../examples/letter.json', import.meta.url)));
const origin = 'https://withpostage.com';
const id = '00000000-0000-4000-8000-000000000001';
const token = 'a'.repeat(64);
const draft = {
  id, token, mode: 'live', status: 'draft', service: letter.service, priceCents: 299,
  reviewUrl: origin + '/review/' + id + '#token=' + token
};

test('public links only carry a recognized service and document mode and make no request', t => {
  const stub = t.mock.method(globalThis, 'fetch', () => assert.fail('Unexpected request'));
  for (const option of ['first_class', 'certified', 'certified_receipt']) {
    assert.equal(editorUrl(option), origin + '/send?service=' + option);
    assert.equal(editorUrl(option, 'upload'), origin + '/send?source=upload&service=' + option);
  }
  assert.throws(() => editorUrl('certified&body=test'));
  assert.throws(() => editorUrl('first_class', { body: 'test' }));
  assert.equal(stub.mock.callCount(), 0);
});

test('prices use no credentials or input', async t => {
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url, origin + '/agent-capabilities.json');
    assert.equal(init.body, undefined);
    assert.equal(init.headers, undefined);
    return Response.json({ mode: 'live', currency: 'USD', services: [{ priceCents: 299 }] });
  });
  assert.equal((await getMailingOptions()).services[0].priceCents, 299);
});

test('template lookup sends a fixed public request and rejects unrelated links', async t => {
  const entry = { id: 'cancel-service', body: 'To [Company]', fields: ['[Company]'],
    editorUrl: origin + '/send?template=cancel-service', previewUrl: origin + '/templates#cancel-service' };
  const stub = t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url, origin + '/letter-templates.json');
    assert.equal(init.body, undefined);
    assert.equal(init.headers, undefined);
    assert.equal(init.redirect, 'error');
    return Response.json({ templates: [entry] });
  });
  await assert.rejects(getLetterTemplate('cancel-service?name=private'));
  assert.equal(stub.mock.callCount(), 0);
  assert.deepEqual(await getLetterTemplate('cancel-service'), entry);
  await assert.rejects(getLetterTemplate('unknown'));
  entry.editorUrl = 'https://example.org/';
  await assert.rejects(getLetterTemplate('cancel-service'));
});

test('no uploads before consent or with ambiguous input', async t => {
  const stub = t.mock.method(globalThis, 'fetch', () => assert.fail('Unexpected request'));
  await assert.rejects(prepareDraft(letter), /Confirm sharing/);
  await assert.rejects(prepareDraft({ ...letter, pdfBase64: 'JVBERi0=' }, { consent: true }), /text or a PDF/);
  await assert.rejects(checkStatus({ id: '../other', token }), /credentials/);
  assert.equal(stub.mock.callCount(), 0);
});

test('only the letter fields are sent and status uses its own bearer', async t => {
  const stub = t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(init.redirect, 'error');
    if (url === origin + '/api/drafts') {
      assert.equal(init.method, 'POST');
      assert.deepEqual(JSON.parse(init.body), letter);
      return Response.json(draft, { status: 201 });
    }
    assert.equal(url, origin + '/api/drafts/' + id);
    assert.equal(init.headers.Authorization, 'Bearer ' + token);
    return Response.json({ id, mode: 'live', status: 'draft' });
  });
  const input = { ...letter, extra: 'ignore', sender: { ...letter.sender, extra: 'ignore' } };
  const result = await prepareDraft(input, { consent: true });
  assert.equal(result.reviewUrl, draft.reviewUrl);
  assert.equal((await checkStatus(result)).status, 'draft');
  assert.equal(stub.mock.callCount(), 2);
});

test('refuse unexpected review links and never retry an uncertain write', async t => {
  const stub = t.mock.method(globalThis, 'fetch', async () => Response.json({
    ...draft, reviewUrl: 'https://example.org/'
  }));
  await assert.rejects(prepareDraft(letter, { consent: true }), /Unexpected draft/);
  assert.equal(stub.mock.callCount(), 1);
});

test('a selected PDF stays local until consent and only its bytes become Base64', async t => {
  const { sender, recipient, service } = letter;
  const bytes = Buffer.from('%PDF-1.7\nfixture');
  const input = { sender, recipient, service, pdfBytes: new Uint8Array(bytes), filename: 'private.pdf' };
  const stub = t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url, origin + '/api/drafts');
    assert.deepEqual(JSON.parse(init.body), { sender, recipient, service, pdfBase64: bytes.toString('base64') });
    return Response.json(draft, { status: 201 });
  });
  await assert.rejects(prepareDraft(input), /Confirm sharing/);
  for (const extra of [
    { body: 'extra' }, { subject: 'extra' }, { pdfBase64: bytes.toString('base64') },
    { pdfBytes: 'https://example.org/private.pdf' }, { pdfBytes: new Uint8Array(3145729) },
    { pdfBytes: Buffer.from('a different file') }
  ]) await assert.rejects(prepareDraft({ ...input, ...extra }, { consent: true }));
  assert.equal(stub.mock.callCount(), 0);
  await prepareDraft(input, { consent: true });
  assert.equal(stub.mock.callCount(), 1);
});
