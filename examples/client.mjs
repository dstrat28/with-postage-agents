// Node 22+. Nothing runs on import. No automatic retries or credential logging.
const origin = 'https://withpostage.com';
const maxPdfBytes = 3 * 1024 * 1024;
const services = ['first_class', 'certified', 'certified_receipt'];
const draftId = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const secret = /^[0-9a-f]{64}$/;

async function fetchJson(path, init = {}) {
  const response = await fetch(origin + path, {
    ...init, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(30_000)
  });
  if (!response.ok) throw new Error('With Postage HTTP ' + response.status);
  return response.json();
}

async function request(path, init) {
  const result = await fetchJson(path, init);
  if (result.mode !== 'live') throw new Error('Live service unavailable.');
  return result;
}

// Select locally. Only the fixed public catalog path goes over the network.
export async function getLetterTemplate(id) {
  if (typeof id !== 'string' || !/^[a-z0-9-]{1,70}$/.test(id)) throw new Error('Invalid template ID.');
  const catalog = await fetchJson('/letter-templates.json');
  const match = catalog.templates?.find(t => t.id === id);
  if (!match || typeof match.body !== 'string' || !Array.isArray(match.fields) ||
      match.editorUrl !== origin + '/send?template=' + id ||
      match.previewUrl !== origin + '/templates#' + id) {
    throw new Error('Unknown or invalid letter template.');
  }
  return match;
}

// A public browser link can hand off the service selection without sharing files or addresses.
export function editorUrl(service, source = 'write') {
  if (!services.includes(service) || !['write', 'upload'].includes(source)) {
    throw new Error('Choose a supported service and document source.');
  }
  const url = new URL('/send', origin);
  if (source === 'upload') url.searchParams.set('source', source);
  url.searchParams.set('service', service);
  return url.href;
}

export async function getMailingOptions() {
  const result = await request('/agent-capabilities.json');
  if (result.currency !== 'USD' || !Array.isArray(result.services) || !result.services.length) {
    throw new Error('Could not confirm pricing.');
  }
  return result;
}

const choices = { standard: 'first_class', tracking: 'certified', signature: 'certified_receipt' };

function checkedChoice(menu, source, service) {
  const matches = menu.services.filter(s => s?.service === service);
  const [option] = matches;
  const url = editorUrl(service, source === 'pdf' ? 'upload' : 'write');
  if (matches.length !== 1 || menu.workflow?.humanCheckoutRequired !== true ||
      option.tracking !== (service !== 'first_class') ||
      option.electronicReturnReceipt !== (service === 'certified_receipt')) {
    throw new Error('Could not confirm this mailing option. Check current pricing before continuing.');
  }
  if (option.priceCents === null) return null;
  if (!Number.isSafeInteger(option.priceCents) || option.priceCents < 1 ||
      option[source === 'pdf' ? 'uploadUrl' : 'editorUrl'] !== url) {
    throw new Error('Could not confirm this mailing option. Check current pricing before continuing.');
  }
  return { service, priceCents: option.priceCents, url };
}

// No address, document, file path, private link or message is accepted.
export async function mailingLink(source, proof) {
  if (arguments.length !== 2 || !['text', 'pdf'].includes(source) ||
      typeof proof !== 'string' || !Object.hasOwn(choices, proof)) {
    throw new Error('Choose text or pdf, then standard, tracking or signature.');
  }
  const menu = await getMailingOptions();
  const choice = checkedChoice(menu, source, choices[proof]);
  if (!choice) throw new Error('This mailing option is unavailable.');
  return { ...choice, currency: menu.currency, draftCreated: false, humanCheckoutRequired: true };
}

// A single snapshot keeps the quote, receipt difference and deposit consistent.
export async function compareMailingLinks(source) {
  if (arguments.length !== 1 || !['text', 'pdf'].includes(source)) {
    throw new Error('Choose text or pdf without any personal details.');
  }
  const menu = await getMailingOptions();
  const { workflow, limits } = menu;
  const limit = source === 'pdf' ? 'maxPdfBytes' : 'maxBodyCharacters';
  if (!Number.isSafeInteger(limits?.maxPages) || limits.maxPages < 1 ||
      !Number.isSafeInteger(limits[limit]) || limits[limit] < 1 ||
      !Number.isSafeInteger(workflow?.minimumDepositCents) || workflow.minimumDepositCents < 0 ||
      workflow.humanCheckoutRequired !== true || workflow.agentCanPay !== false || workflow.agentCanSend !== false) {
    throw new Error('Could not verify the limits, deposit and payment requirements.');
  }
  const options = [], unavailable = [];
  for (const service of services) {
    const item = checkedChoice(menu, source, service);
    if (item) options.push(item);
    else unavailable.push(service);
  }
  if (!options.length) throw new Error('No live mailing prices available.');
  const certified = options.find(s => s.service === 'certified');
  const receipt = options.find(s => s.service === 'certified_receipt');
  return {
    mode: menu.mode, currency: menu.currency, source,
    limits: { maxPages: limits.maxPages, [limit]: limits[limit] },
    minimumDepositCents: workflow.minimumDepositCents, options, unavailable,
    receiptDifferenceCents: certified && receipt ? receipt.priceCents - certified.priceCents : null,
    draftCreated: false, humanCheckoutRequired: true
  };
}

function scoped({ id, token }) {
  return typeof id === 'string' && draftId.test(id) &&
    typeof token === 'string' && secret.test(token);
}

function address(value) {
  const { name, line1, line2, city, state, zip } = value ?? {};
  if (![name, line1, city, state, zip].every(v => typeof v === 'string' && v.trim()) ||
      (line2 !== undefined && typeof line2 !== 'string')) {
    throw new Error('Supply complete sender and recipient addresses.');
  }
  return { name, line1, line2, city, state, zip };
}

// Call only after the sender has agreed to this specific upload.
// If the request times out, check for an existing draft before trying again.
export async function prepareDraft(input, { consent } = {}) {
  if (consent !== true) throw new Error('Confirm sharing the letter and addresses first.');
  const { sender, recipient, service, body, subject, pdfBytes } = input;
  let { pdfBase64 } = input;
  if (!services.includes(service)) {
    throw new Error('Choose a service.');
  }
  // Only encode the bytes supplied by the caller. Never open a path or URL.
  if (pdfBytes !== undefined) {
    if (!(pdfBytes instanceof Uint8Array) || pdfBytes.length > maxPdfBytes ||
        pdfBase64 !== undefined || body !== undefined || subject !== undefined) {
      throw new Error('Supply only the selected PDF bytes, up to 3 MiB.');
    }
    pdfBase64 = Buffer.from(pdfBytes).toString('base64');
  }
  const text = typeof body === 'string' && body.trim() && body.length <= 12000 && pdfBase64 === undefined &&
    (subject === undefined || (typeof subject === 'string' && subject.length <= 150));
  const pdf = typeof pdfBase64 === 'string' && pdfBase64.length <= 4 * Math.ceil(maxPdfBytes / 3) &&
    pdfBase64.startsWith('JVBERi0') &&
    body === undefined && subject === undefined;
  if (!text && !pdf) throw new Error('Supply letter text or a PDF.');
  const payload = { sender: address(sender), recipient: address(recipient), service, body, subject, pdfBase64 };
  const draft = await request('/api/drafts', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
  });
  if (!scoped(draft) || draft.status !== 'draft' || draft.service !== service ||
      !Number.isSafeInteger(draft.priceCents) || draft.priceCents <= 0 ||
      draft.reviewUrl !== origin + '/review/' + draft.id + '#token=' + draft.token) {
    throw new Error('Unexpected draft response. Check for an existing draft before retrying.');
  }
  return draft;
}

export async function checkStatus(draft) {
  if (!scoped(draft)) throw new Error('Missing draft credentials.');
  const result = await request('/api/drafts/' + draft.id, {
    headers: { Authorization: 'Bearer ' + draft.token }
  });
  if (result.id !== draft.id || !result.status) throw new Error('Could not verify status.');
  return result;
}
