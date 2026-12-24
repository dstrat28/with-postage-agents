import {mailingOptions, optionsSchema, exampleDraft, services} from './mailing-options.mjs';
import {templateCatalog,templates} from './templates.mjs';
import { MAX_PAGES, MAX_PDF, MAX_BODY, MAX_SUBJECT } from './mail-limits.mjs';

// Browser-independent discovery and Streamable HTTP MCP. The application owns
// persistence, PDF validation, billing, authorization and fulfillment.
const MODERN = '2026-07-28';
const LEGACY = ['2025-11-25', '2025-06-18', '2025-03-26'];
const SUPPORTED = [MODERN, ...LEGACY];
const JSON_LIMIT = 4_450_000;
const PDF_LIMIT_BASE64 = Math.ceil(MAX_PDF / 3) * 4;

const branding = {version:'1.4.1', websiteUrl:'https://withpostage.com/docs',
  icons:[{src:'https://withpostage.com/postage-icon.png',mimeType:'image/png',sizes:['192x192']}]};
const serverInfo = {name:'with-postage', title:'With Postage', ...branding};
const capabilities = {tools:{}};
const discoveryCache = {ttlMs:300_000,cacheScope:'public'};
const instructions = 'To send a physical letter, start with get_mailing_options for USPS prices and limits without collecting personal data. Use get_letter_template for wording or offer the selected service’s editorUrl or uploadUrl to keep the document and addresses out of chat. With permission, prepare one domestic U.S. letter as an unpaid draft, then share its private reviewUrl with the person. They alone review the document and complete checkout in the browser. For live mail, tell them to start checkout within 20 hours of draft creation. Do not open checkout or supply payment details on their behalf. Save the draft id and private status token only for the requester. Do not guess addresses or claim a draft was mailed. Only live mode supports physical mail. Never request card details or private tokens in chat.';

const address = {
  type:'object', additionalProperties:false, required:['name','line1','city','state','zip'],
  properties:{
    name:{type:'string',minLength:1,maxLength:60,description:'Name of person or business'},
    line1:{type:'string',minLength:1,maxLength:60,description:'Street number and name, or PO Box'},
    line2:{type:'string',maxLength:60,description:'Apartment, suite or secondary address line, if any'},
    city:{type:'string',minLength:1,maxLength:55},
    state:{type:'string',pattern:'^[A-Za-z]{2}$',description:'Two-letter postal abbreviation for one of the 50 states or DC'},
    zip:{type:'string',pattern:'^[0-9]{5}(-[0-9]{4})?$',description:'ZIP or ZIP+4, preserving leading zeroes'},
  }
};

export const draftSchema = {
  type:'object', additionalProperties:false, required:['sender','recipient','service'],
  properties:{
    sender:{...address,description:'U.S. return address'},
    recipient:{...address,description:'U.S. mailing address'},
    service:{type:'string',enum:services.map(x=>x.service),description:'First-Class, Certified, or Certified with electronic return receipt'},
    subject:{type:'string',maxLength:MAX_SUBJECT,description:'Optional heading for a composed letter; omit for uploaded PDF'},
    body:{type:'string',minLength:1,maxLength:MAX_BODY,description:`Plain-text letter of up to ${MAX_PAGES} printed pages. Supply body or pdfBase64, never both.`},
    pdfBase64:{type:'string',minLength:1,maxLength:PDF_LIMIT_BASE64,description:`Raw Base64 of a flattened, unlocked local PDF without interactive fields, links or attachments (up to 3 MiB and ${MAX_PAGES} portrait US Letter pages), not a URL or data URI. Supply body or pdfBase64, never both.`},
  }
};

const draftResult = {
  type:'object',
  properties:{
    id:{type:'string'}, token:{type:'string',description:'Private token for this draft only. Do not publish.'},
    reviewUrl:{type:'string',format:'uri',description:'Private browser link to review the print proof and approve checkout.'},
    proofUrl:{type:'string',format:'uri',description:'Private browser link that opens the PDF preview.'},
    service:draftSchema.properties.service,pages:{type:'integer',minimum:1,maximum:MAX_PAGES},
    expiresAt:{type:'string',format:'date-time',description:'Expiration of unpaid review access. The sender has 20 hours from live draft creation to start browser checkout.'},
    priceCents:{type:'integer',minimum:0,description:'Integer U.S. cents.'},
    mode:{type:'string',description:'Whether this order is in sandbox/test mode or live.'},
    status:{type:'string',description:'Current order state. Draft status never indicates payment or mailing.'},
  },
  required:['id','token','reviewUrl','proofUrl','priceCents','mode','status','service','pages','expiresAt'],
};

const statusInput = {
  type:'object', required:['id','token'], additionalProperties:false,
  properties:{
    id:{type:'string',minLength:1,description:'ID from create_mail_draft'},
    token:{type:'string',minLength:1,description:'Private draft token from create_mail_draft'},
  },
};
// Keep null distinct from a missing value without requiring array-valued types.
const nullableTrackingUrl={anyOf:[{type:'string',format:'uri'},{type:'null'}]};
const statusResult = {
  type:'object', additionalProperties:true,
  properties:{
    id:{type:'string'}, mode:{type:'string'}, status:{type:'string'},
    service:draftSchema.properties.service,pages:{type:'integer'},priceCents:{type:'integer'},createdAt:{type:'string',format:'date-time'},
    trackingNumber:{anyOf:[{type:'string'},{type:'null'}],
      description:'For Certified Mail marked mailed, null means we have not received the number yet. Tracking is included. Check the same order later. A number alone does not confirm mailing.'},
    trackingUrl:{...nullableTrackingUrl,description:'USPS link for the requester once both mailing and the Certified Mail number are recorded. Never substitute a review link or token.'},
    returnReceiptUrl:nullableTrackingUrl,expiresAt:{type:'string',format:'date-time'},
  },
  required:['id','status'],
};
const templateInput={
  type:'object',additionalProperties:false,
  properties:{id:{type:'string',enum:templates.map(([, ,id])=>id),description:'Optional template ID. Omit it to list titles and IDs.'}},
};
// REST always includes full text. MCP lists a compact index until an ID is selected.
function templateSchema(full){
  return {type:'object',required:['instructions','templates'],properties:{
    instructions:{type:'string'},templates:{type:'array',items:{type:'object',
      required:['id','category','title',...(full?['body','fields','editorUrl','previewUrl']:[])],
      properties:{id:{type:'string'},category:{type:'string'},title:{type:'string'},body:{type:'string'},
        fields:{type:'array',items:{type:'string'}},editorUrl:{type:'string',format:'uri'},previewUrl:{type:'string',format:'uri'}}}},
  }};
}

export const mailTools = Object.freeze([
  {
    name:'get_mailing_options',title:'Compare USPS letter prices and tracking',
    description:'Check total USPS prices for physical mail, tracking, signature options, limits and human approval rules. Use {} without personal data. Offer editorUrl for local text preview or uploadUrl for a PDF. No draft or charge. Quote only live prices.',
    inputSchema:{type:'object',properties:{},additionalProperties:false},outputSchema:optionsSchema,
    annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false},
  },
  {
    name:'get_letter_template',title:'Find a USPS letter template',
    description:'Use {} to list letter titles and IDs, or an id such as cancel-service for editable wording, fields and a public editor link. No personal details needed. Replace or remove all bracketed fields before preparing a draft. This lookup creates no draft.',
    inputSchema:templateInput,outputSchema:templateSchema(false),
    annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false},
  },
  {
    name:'create_mail_draft', title:'Prepare a physical letter for review',
    description:'With permission, prepare one USPS First-Class or Certified Mail letter for human review. Requires exact sender and recipient addresses and text or PDF. Returns a private review link. Creates only an unpaid draft. It cannot pay or mail the letter.',
    inputSchema:draftSchema, outputSchema:draftResult,
    annotations:{readOnlyHint:false, destructiveHint:false, idempotentHint:false, openWorldHint:true},
  },
  {
    name:'get_mail_status', title:'Check mail status',
    description:'Check the status of a With Postage draft or order using its own private token. Returns stored fulfillment status and carrier tracking when recorded. Does not contact the printer, trigger emails, or change the order.',
    inputSchema:statusInput, outputSchema:statusResult,
    annotations:{readOnlyHint:true, destructiveHint:false, idempotentHint:true, openWorldHint:true},
  },
]);

const standardServer = {serverInfo,instructions,tools:mailTools,endpoint:'/mcp',docs:'/docs',
  description:'Physical mail for AI agents. Check prices and prepare a letter from text or a PDF for human review.'};
// Use an explicit public allowlist. Checking a private order is also read-only,
// but requires a credential and must never be available through this connection.
const publicServer = {
  serverInfo:{name:'with-postage-read-only',title:'With Postage prices and templates',...branding,websiteUrl:branding.websiteUrl+'#read-only'},
  instructions:'Compare public USPS prices with get_mailing_options and find sample wording with get_letter_template. Use only {} or a listed template id. Share an editorUrl or uploadUrl so the sender can enter their own letter, file and addresses on With Postage. Never request personal details or credentials. This connection cannot create a draft, check orders, charge or mail anything.',
  tools:mailTools.filter(t=>['get_mailing_options','get_letter_template'].includes(t.name)),
  endpoint:'/mcp/read-only',docs:'/docs#read-only',
  description:'Look up USPS prices and letter templates without access to drafts or orders.',
};

const secure = {'cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer'};
const json = (value, status=200, headers={}) => Response.json(value,{status,headers:{...secure,...headers}});
const plain = (value, status=200, headers={}) => new Response(value,{status,headers:{'content-type':'text/plain; charset=utf-8',...secure,...headers}});
const has = (x,k) => Object.hasOwn(x,k);
const record = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const error = (id,code,message,status=400,data,headers={}) =>
  json({jsonrpc:'2.0',id:id ?? null,error:{code,message,...(data?{data}:{})}},status,headers);

function acceptsJson(value){
  return value === null || value.split(',').some(v => {
    const [kind,...params] = v.split(';').map(s=>s.trim().toLowerCase());
    return ['application/json','application/*','*/*'].includes(kind) &&
      !params.some(p => /^q\s*=\s*0(?:\.0+)?$/.test(p));
  });
}

class BodyTooLarge extends Error {}
async function readJson(req){
  const declared = Number(req.headers.get('content-length'));
  if (declared > JSON_LIMIT) throw new BodyTooLarge();
  const reader = req.body?.getReader();
  if (!reader) throw new SyntaxError();
  let size=0;
  const chunks=[];
  try {
    for (;;) {
      const {done,value}=await reader.read();
      if (done) break;
      size+=value.byteLength;
      if (size > JSON_LIMIT) {
        // Cancellation must not delay responding to an oversize request.
        reader.cancel().catch(()=>{});
        throw new BodyTooLarge();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const all=new Uint8Array(size);
  let pos=0;
  for(const chunk of chunks){all.set(chunk,pos);pos+=chunk.byteLength;}
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(all));
}

const fieldsMatch = (value, schema) =>
  record(value) && Object.keys(value).every(k => has(schema.properties,k));
const clean = (s, max=1024) => typeof s === 'string' && s.trim().length > 0 && s.length <= max;
function validAddress(a){
  return fieldsMatch(a,address) && address.required.every(k=>clean(a[k])) &&
    (!has(a,'line2') || typeof a.line2==='string') &&
    /^[A-Za-z]{2}$/.test(a.state) && /^[0-9]{5}(-[0-9]{4})?$/.test(a.zip);
}
function validateDraft(a) {
  if (!fieldsMatch(a,draftSchema)) return 'Supply sender, recipient, a mail service, and a letter body or PDF.';
  if (!validAddress(a.sender) || !validAddress(a.recipient)) return 'Supply complete U.S. sender and recipient addresses, including two-letter state and ZIP.';
  if (!draftSchema.properties.service.enum.includes(a.service)) return 'Choose first_class, certified, or certified_receipt.';
  if (has(a,'body') === has(a,'pdfBase64')) return 'Supply exactly one of body or pdfBase64.';
  if (has(a,'body') && !clean(a.body,MAX_BODY)) return 'The letter body must be 1 to 12,000 characters.';
  if (has(a,'pdfBase64') && (typeof a.pdfBase64 !== 'string' || !a.pdfBase64.startsWith('JVBERi0'))) return 'Supply the PDF as raw Base64, not a link or data URI.';
  if (has(a,'pdfBase64') && a.pdfBase64.length > PDF_LIMIT_BASE64) return 'The PDF cannot exceed 3 MiB.';
  if (a.subject?.length>MAX_SUBJECT) return 'Keep the subject to 150 characters or fewer.';
  if (has(a,'subject') && (typeof a.subject !== 'string' || has(a,'pdfBase64'))) return 'An optional subject can only accompany a text letter.';
  return null;
}

function decodeHeader(s) {
  if (!s?.startsWith('=?base64?')) return s;
  if (!s.endsWith('?=')) return undefined;
  try {return new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(s.slice(9,-2)), c=>c.charCodeAt(0)));}
  catch {return undefined;}
}

function toolFailure(message,modern){
  return {...(modern?{resultType:'complete'}:{}),isError:true,content:[{type:'text',text:message}]};
}
function publicToolError(e,fallback){
  const code = Number(e?.statusCode ?? e?.status);
  if (code===429) return 'Too many requests. Try again later.';
  if (code===413) return 'The uploaded document is too large.';
  if (code===404 || code===403 || code===401) return 'Draft unavailable or the private token is incorrect.';
  if (code===410) return 'This draft has expired. Prepare a new one.';
  // Only explicitly designated public messages may cross this boundary.
  if (code>=400 && code<500 && clean(e?.publicMessage,240)) return e.publicMessage;
  if (code===400 || code===422) return 'Could not use this document or address. Check that your PDF and addresses meet the draft requirements.';
  return fallback;
}

async function mcp(req,context,server){
  const {tools,serverInfo,instructions}=server;
  const {base,allowedOrigins=[],create,status}=context;
  const origin=req.headers.get('origin');
  if (origin!==null && origin!==new URL(base).origin && !allowedOrigins.includes(origin)) return error(null,-32000,'Origin not allowed.',403);
  if (req.method!=='POST') return plain('This MCP endpoint accepts Streamable HTTP POST requests.',405,{allow:'POST'});
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers.get('content-type') ?? '')) return error(null,-32600,'Expected application/json.',415);
  if (!acceptsJson(req.headers.get('accept'))) return error(null,-32600,'This endpoint responds with application/json.',406);
  let msg;
  try {msg=await readJson(req);}
  catch (e) {return e instanceof BodyTooLarge ? error(null,-32600,'Request is too large.',413) : error(null,-32700,'Invalid JSON.');}
  if(!record(msg)||msg.jsonrpc!=='2.0'||(has(msg,'id')&&
      !(typeof msg.id==='string'||Number.isSafeInteger(msg.id)))) return error(null,-32600,'Invalid JSON-RPC request.');
  if (typeof msg.method!=='string') {
    // No server-initiated RPCs: a response from a client is not expected.
    return error(msg.id,-32600,'Expected a JSON-RPC request or notification.');
  }
  const {id,method,params}=msg;
  if (params!==undefined&&!record(params)) return error(id,-32602,'Invalid request parameters.');
  const version=req.headers.get('mcp-protocol-version');
  const meta=record(params?._meta)?params._meta:{};
  const bodyVersion=meta['io.modelcontextprotocol/protocolVersion'];
  const modern=version===MODERN||bodyVersion===MODERN;
  if(version!==null&&!SUPPORTED.includes(version)) return error(id,-32022,'Unsupported protocol version.',400,{supported:SUPPORTED,requested:version});
  if (modern) {
    if(version!==MODERN||bodyVersion!==MODERN||req.headers.get('mcp-method')!==method||
       (method==='tools/call'&&decodeHeader(req.headers.get('mcp-name'))!==params?.name)) {
      return error(id,-32020,'Required MCP headers are missing or do not match the request.');
    }
    const clientInfo=meta['io.modelcontextprotocol/clientInfo'];
    if (!record(clientInfo)||!clean(clientInfo.name,256)||!clean(clientInfo.version,256)||
        !record(meta['io.modelcontextprotocol/clientCapabilities'])) return error(id,-32602,'Missing required client metadata.');
  }
  if (!has(msg,'id')) {
    // Never create drafts from notification-shaped input.
    if (!method.startsWith('notifications/')) return error(null,-32600,'This method requires a request id.');
    return new Response(null,{status:202,headers:secure});
  }
  const replyHeaders = {'x-robots-tag':'noindex, nofollow'};
  if (modern) replyHeaders['mcp-protocol-version']=MODERN;
  const respond = result => json({jsonrpc:'2.0',id,result},200,replyHeaders);
  const complete = fields => ({...(modern?{resultType:'complete'}:{}),...fields});
  if (method==='server/discover'&&modern) {
    return respond(complete({supportedVersions:SUPPORTED,capabilities,
      _meta:{'io.modelcontextprotocol/serverInfo':serverInfo},instructions,...discoveryCache}));
  }
  if (method==='initialize'&&!modern) {
    const requested=params?.protocolVersion;
    return respond({protocolVersion:LEGACY.includes(requested)?requested:LEGACY[0],capabilities,serverInfo,instructions});
  }
  if (method==='ping') return respond(complete({}));
  if (method==='tools/list') return respond(complete({tools,...(modern?discoveryCache:{})}));
  if (method!=='tools/call') return error(id,-32601,'Method not found.',modern?404:200,undefined,replyHeaders);
  const name=params?.name, args=params?.arguments;
  if (!tools.some(t=>t.name===name)) return error(id,-32602,'Unknown tool.',modern?400:200,undefined,replyHeaders);
  const fail = message => respond(toolFailure(message,modern));
  let result;
  if (name==='get_mailing_options') {
    if (args!==undefined && (!record(args)||Object.keys(args).length)) return fail('Use an empty object. No addresses or letter content are needed.');
    result=mailingOptions(context,{readOnly:server===publicServer});
    if(server===publicServer){
      const {templates,samplePdf,faq,composer,pricing,privacy,support}=result.links;
      result.links={docs:base+server.docs,mcp:base+server.endpoint,templates,samplePdf,faq,composer,pricing,privacy,support};
    }
  } else if (name==='get_letter_template') {
    if (context.prelaunch) return fail('Templates are not available yet.');
    if (args!==undefined&&!fieldsMatch(args,templateInput)) return fail('Use {} or a template id only. Leave out personal details.');
    const catalog=templateCatalog(base);
    if (args&&has(args,'id')) {
      const chosen=catalog.templates.find(t=>t.id===args.id);
      if (!chosen) return fail('Unknown template. Call get_letter_template with {} for the available IDs.');
      result={instructions:catalog.instructions,templates:[chosen]};
    } else {
      result={instructions:'Call get_letter_template with the chosen id to read the wording and fields. Do not include personal details.',
        templates:catalog.templates.map(({id,title,category})=>({id,title,category}))};
    }
  } else if (name==='create_mail_draft') {
    const invalid=validateDraft(args);
    if(invalid) return fail(invalid);
    try {result=await create(args);}
    catch(e) {return fail(publicToolError(e,'Could not prepare the draft. Try again later.'));}
    if(!record(result)) return fail('Could not prepare the draft. Try again later.');
    // Do not echo letter text or unneeded provider internals.
    result = Object.fromEntries(Object.keys(draftResult.properties).filter(k=>has(result,k)).map(k=>[k,result[k]]));
  } else {
    if (!fieldsMatch(args,statusInput)||!clean(args.id,256)||!clean(args.token,512)) return fail('Supply the draft ID and its private token.');
    try {result=await status(args.id,args.token);}
    catch(e) {return fail(publicToolError(e,'Could not check this draft. Try again later.'));}
    if(!record(result)) return fail('Draft unavailable or the private token is incorrect.');
    result = Object.fromEntries(['id','mode','status','priceCents','service','trackingNumber','trackingUrl',
      'returnReceiptUrl','pages','createdAt','updatedAt','expiresAt','paidAt','mailedAt','deliveredAt'].filter(k=>has(result,k)).map(k=>[k,result[k]]));
  }
  return respond(complete({content:[{type:'text',text:JSON.stringify(result)}],structuredContent:result}));
}

function response(schema,description){
  return {description,content:{'application/json':{schema}}};
}
function openapi(base,prelaunch=false){
  return {
    openapi:'3.1.0',
    info:{title:'With Postage USPS Letter API',contact:{name:'With Postage support',url:base+'/support'},version:branding.version,description:prelaunch?'Public drafting and checkout have not opened. Do not attempt a live draft or payment. '+instructions:instructions},
    servers:[{url:base}],externalDocs:{url:base+'/docs'},
    paths:{
      '/agent-capabilities.json':{get:{
        operationId:'getMailingOptions',summary:'Compare USPS prices and document limits without providing personal data',
        description:'Returns per-letter totals, human review requirements and links to preview text locally or select a PDF. Only live prices apply to real mail. No account, address or document required.',
        responses:{'200':response(optionsSchema,'Mailing options and available prices.')},
      }},
      ...prelaunch?{}:{'/letter-templates.json':{get:{
        operationId:'listLetterTemplates',summary:'Get editable USPS letter templates and their fields',
        description:'Read-only writing examples. No user data required. Confirm facts and remove or replace every bracketed field before drafting.',
        responses:{'200':response(templateSchema(true),'Letter text, placeholders and start links grouped by category.')},
      }}},
      '/api/drafts': {post:{
        operationId:'createMailDraft',
        summary:'Prepare an unpaid U.S. letter draft',
        description:'Accepts full U.S. addresses and exactly one document source. The requester must review the proof and check out in the browser. This operation never charges anyone or mails a letter.',
        requestBody:{required:true,content:{'application/json':{example:exampleDraft,schema:{...draftSchema,oneOf:[
          {required:['body'],not:{required:['pdfBase64']}},
          {required:['pdfBase64'],not:{anyOf:[{required:['body']},{required:['subject']}]}},
        ]}}}},
        responses:{
          '201':response(draftResult,'Draft prepared; private proof and review link included.'),
          '400':{description:'Invalid request fields or unsupported document.'},
          '413':{description:'Document or request exceeds size limits.'},
          '422':{description:'Check the address, text or PDF against the document limits.'},
          '429':{description:'Rate limit exceeded.'},
          '503':{description:'Drafts are not available in this environment right now. Read the current availability in the setup guide before retrying.'},
        },
      }},
      '/api/drafts/{id}': {get:{
        operationId:'getMailDraftStatus',summary:'Check a draft or order',
        description:'Requires this particular draft’s private token. Tracking may not be available for every mail service.',
        parameters:[{name:'id',in:'path',required:true,schema:{type:'string'}}],
        security:[{DraftToken:[]}],
        responses:{'200':response(statusResult,'Status for the draft or order.'),'404':{description:'Draft not found or token invalid.'},'503':{description:'Status is not available in this environment right now.'}},
      }},
    },
    components:{securitySchemes:{DraftToken:{type:'http',scheme:'bearer',description:'Use the private token from draft creation.'}}},
  };
}

function llms(config){
  const {base,prelaunch}=config;
  const options=mailingOptions(config);
  const rates=options.services.map(({service,name,priceCents,description})=>
    `- \`${service}\` — ${name}, ${priceCents===null?'price unavailable':'$'+(priceCents/100).toFixed(2)}. ${description}`).join('\n');
  return `# With Postage

> Send a physical letter through USPS from text or a PDF. No account, API key or prepaid balance is required to draft. A person reviews the exact PDF, addresses and total in a browser and pays there. These MCP tools cannot buy postage or send mail.
${prelaunch?'\nStatus: public drafting and checkout have not opened. Do not attempt a draft or payment.':options.mode==='live'?'':'\nTest mode. Only use fictional data. No physical letter will be mailed.'}

## Check prices before asking for addresses

Call MCP \`get_mailing_options\` with {} or GET ${base}/agent-capabilities.json. Neither creates a draft. ${options.mode==='live'?'Prices in USD':'Test prices only'} are per letter and include black-and-white printing, a separate address sheet, an envelope and USPS postage. Confirm the total on the draft.
${prelaunch?'':rates}

Both addresses must be in the 50 U.S. states or DC. One recipient per letter. No bulk campaigns, international mail, packages, color printing, wet-ink originals or unattended sending. For a price question alone, stop after the quote. Choose First-Class for ordinary mail, Certified for a delivery or attempt record, and Certified with electronic Return Receipt for a signature copy when available. No guaranteed arrival date.

${prelaunch?'':'## If the chat cannot create drafts\n\nReturn the finished letter as plain text and the selected public editorUrl as a separate link. Keep both addresses out of chat. The sender can use Print preview on their device before entering addresses. For an existing PDF, share uploadUrl. A link is not a created draft or proof of mailing. [Chat to letter guide]('+base+'/ai-agent-mail).\n\n'}## Connect

- [Agent setup](${base}/docs) for [ChatGPT, Claude or Gemini](${base}/docs#setup-chat), [Codex](${base}/docs#setup-codex), [Claude Code](${base}/docs#setup-claude-code), [Cursor](${base}/docs#setup-cursor), [VS Code](${base}/docs#setup-vscode) and [Gemini CLI](${base}/docs#setup-gemini-cli). Custom connections depend on account permissions.
${config.index&&!prelaunch?'- [MCP adapter, client examples and setup files](https://github.com/dstrat28/with-postage-agents) and [Agent Skill](https://github.com/dstrat28/with-postage-agents/blob/main/skills/with-postage/SKILL.md).\n':''}- [Remote MCP](${base}/mcp) via Streamable HTTP POST. No setup key. For Codex run \`codex mcp add with-postage --url ${base}/mcp\`. For Claude Code run \`claude mcp add --transport http with-postage ${base}/mcp\`.
${prelaunch?'':'- [Read-only setup]('+base+'/docs#read-only) at '+base+'/mcp/read-only for public prices and templates only. This separate connection cannot create a draft or read order status. Use the public editor or upload link to keep addresses and files out of chat.\n'}- [OpenAPI](${base}/openapi.json) for REST prices, [draft creation](${base}/docs#api-draft) and [scoped status](${base}/docs#api-status).${config.index&&!prelaunch?'\n- [Official MCP Registry](https://registry.modelcontextprotocol.io/?q=withpostage) — com.withpostage/usps-letters-and-certified-mail.':''}
- [Letter templates](${base}/templates)${prelaunch?'':' and [full text with fields as JSON]('+base+'/letter-templates.json)'} for cancellation, repair, refund, move-out and other letters.${prelaunch?'':' Call MCP get_letter_template with {} to list titles or {"id":"cancel-service"} to load one. Do not send personal details to this tool.'} Confirm the facts. Replace or remove every bracketed field. Never claim something is enclosed unless it is in the document.
- [Web composer](${base}/send) for users who prefer to enter addresses themselves.${prelaunch?'':' [Choose text or PDF by service]('+base+'/docs#handoff).'} [Upload a PDF](${base}/send?source=upload) if the client cannot pass file bytes. Never include personal data in a URL.${prelaunch?'':' If the user wants a link, share the selected service’s editorUrl or uploadUrl. Opening a link creates no draft.\n'+options.services.filter(s=>s.priceCents!==null).map(({editorUrl,uploadUrl,name})=>'  - '+name+': [write or paste]('+editorUrl+') or [choose a PDF]('+uploadUrl+').').join('\n')}
- [Mailing prices](${base}/mailing-prices), [tracking](${base}/how-mail-tracking-works), [compare services](${base}/compare), [privacy](${base}/privacy), [terms](${base}/terms) and [support](${base}/support).
${config.index&&!prelaunch?'- [What four extra pages cost]('+base+'/compare#page-costs) compares one and five pages. [Prices, sample sizes and sources]('+base+'/compare.json) come from With Postage. Use each provider’s price, terms and review date when quoting. Each median covers four extra pages.\n':''}${prelaunch?'':'- [Mailing FAQ]('+base+'/faq) covers agent access, supported addresses, proof, missing orders and cancellation. [Compare five-page prices]('+base+'/compare#five-pages) for multi-page letters.'}

## Prepare one letter with permission

1. Confirm the requester wants to share this content and both mailing addresses with With Postage. Never infer missing fields, upload unrelated files or use placeholder addresses. For a text letter, include any date, greeting, signature and other text that should appear on the page.
2. Use \`create_mail_draft\` or POST application/json to ${base}/api/drafts. The same object works for both. This example is fictional. Do not submit it as a real letter.

    ${JSON.stringify(exampleDraft)}

Each address requires name, line1, city, two-letter state and ZIP (string, ZIP+4 allowed). Include line2 when needed. Letters can be up to ${MAX_PAGES} pages, excluding the address sheet. Choose exactly one document source:
- body (plain text up to 12,000 characters) with optional subject (up to 150 characters)
- pdfBase64 (raw Base64 bytes of a flattened, unlocked portrait US Letter PDF up to 3 MiB, no links, attachments, interactive fields, subject or body). Never send a URL or data URI. Use the web composer if you cannot safely provide file bytes.

3. On success (REST 201), check mode, service, pages and priceCents. Give the intended person the complete reviewUrl privately and stop before checkout. In live mode, tell the sender to start browser checkout within 20 hours of draft creation. Unpaid review links expire after 48 hours. If payment may have started, check the existing order before preparing another draft. A review URL includes a private access fragment. Anyone with it can see the document and addresses. Preserve the fragment. Never publish links, tokens or document data in shared logs.
4. For follow-up use \`get_mail_status\` with id and token or GET ${base}/api/drafts/{id} with Authorization: Bearer <token> for this draft only. Do not ask the user to paste a private draft token into chat. Draft, paid and printer acceptance do not establish mailing. Report USPS handoff or delivery only when recorded. A delivery attempt is not delivery.

For a mailed Certified letter with a null trackingNumber, tell the sender that tracking is included and the number will appear on their order page. Check that same order later. Share trackingUrl privately with the requester when available. A number alone does not confirm mailing.

For certified_receipt after delivery, returnReceiptUrl opens USPS tracking. The person requests the electronic signature record from USPS there. The tracking page alone is not the signature record.

Never transmit card details, protected health information, government identifiers, passwords or authentication secrets through an assistant. Correct invalid inputs with the user. Wait on HTTP 429. After a timeout, check whether the draft exists before retrying. If status is uncertain or needs_review, contact support before preparing a replacement.
`;
}

export const discoveryPaths=['/openapi.json','/llms.txt','/agent-capabilities.json','/letter-templates.json','/.well-known/api-catalog',
  '/.well-known/mcp/server-card.json','/.well-known/mcp.json','/.well-known/mcp/read-only.json'];

// RFC 9727. All entries describe public interfaces. No order URLs or credentials.
function apiCatalog(base){
  const docs=[{href:base+'/docs',type:'text/html'}];
  return {linkset:[
    {anchor:base+'/api/drafts','service-doc':docs,'service-desc':[{href:base+'/openapi.json',type:'application/json'}]},
    {anchor:base+'/mcp','service-doc':docs,'service-desc':[{href:base+'/.well-known/mcp/server-card.json',type:'application/json'}]},
    {anchor:base+publicServer.endpoint,'service-doc':[{href:base+publicServer.docs,type:'text/html'}],
      'service-desc':[{href:base+'/.well-known/mcp/read-only.json',type:'application/json'}]},
  ]};
}

// A static discovery hint for clients using the proposed MCP server card format.
// The protocol handshake and tools/list remain authoritative.
function serverCard(base,server){
  const {serverInfo,description,docs,endpoint,instructions,tools}=server;
  return {version:'1.0',protocolVersion:LEGACY[0],serverInfo,description,
    documentationUrl:base+docs,transport:{type:'streamable-http',endpoint:base+endpoint},
    capabilities,authentication:{required:false},instructions,tools};
}

export async function agent(req,context){
  const base=context.base.replace(/\/$/,'');
  const config={mode:'sandbox',...context,base};
  const path=new URL(req.url).pathname;
  if (path===standardServer.endpoint) return mcp(req,config,standardServer);
  if (path===publicServer.endpoint){
    if(config.prelaunch)return plain('Not available.',503,{'x-robots-tag':'noindex, nofollow'});
    const {mode,price,allowedOrigins}=config;
    return mcp(req,{base,mode,price,allowedOrigins},publicServer);
  }
  if (!discoveryPaths.includes(path)) return plain('Not found.',404);
  if (req.method!=='GET'&&req.method!=='HEAD') return plain('Method not allowed.',405,{allow:'GET, HEAD'});
  const headers={...secure,'content-type':'application/json; charset=utf-8'};
  if(!context.index)headers['x-robots-tag']='noindex, nofollow';
  // Only the public, input-free descriptions above. Private draft and MCP requests never reach this branch.
  if(context.index&&!config.prelaunch)headers['access-control-allow-origin']='*';
  let data;
  if(path==='/llms.txt'){
    headers['content-type']='text/plain; charset=utf-8';
    data=llms(config);
  }else if(path==='/openapi.json')data=openapi(base,config.prelaunch);
  else if(path==='/agent-capabilities.json')data=mailingOptions(config);
  else if(config.prelaunch)return plain('Not available.',404,{'x-robots-tag':'noindex, nofollow'});
  else if(path==='/letter-templates.json')data=templateCatalog(base);
  else if(path==='/.well-known/api-catalog'){
    headers['content-type']='application/linkset+json; profile="https://www.rfc-editor.org/info/rfc9727"';
    data=apiCatalog(base);
  }else data=serverCard(base,path==='/.well-known/mcp/read-only.json'?publicServer:standardServer);
  return new Response(req.method==='HEAD'?null:typeof data==='string'?data:JSON.stringify(data),{headers});
}
