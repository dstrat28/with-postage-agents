import {MAX_PAGES, MAX_PDF, MAX_SUBJECT, MAX_BODY} from './mail-limits.mjs';

export const BROWSER_CHECKOUT_START_HOURS=20;

export const services = [
  {service:'first_class', name:'First-Class Mail', description:'For everyday letters. No delivery confirmation', tracking:false, electronicReturnReceipt:false},
  {service:'certified', name:'Certified Mail', description:'Track delivery or a delivery attempt.', tracking:true, electronicReturnReceipt:false},
  {service:'certified_receipt', name:'Certified Mail with electronic Return Receipt', description:'Adds a copy of the signature.', tracking:true, electronicReturnReceipt:true},
];

export const exampleDraft = {
  sender:{name:'Jamie Example',line1:'10 Sample St',city:'Boston',state:'MA',zip:'02108'},
  recipient:{name:'Example Garden Club',line1:'20 Sample Ave',city:'Portland',state:'OR',zip:'97205'},
  service:'first_class',
  subject:'Thank you for the seeds',
  body:'Dear Garden Club,\n\nThe first sunflowers opened this week. Thank you for sharing seeds with our class. We saved a few to plant next spring.\n\nWarmly,\nJamie',
};

export function mailingOptions({base,price,mode,prelaunch},{readOnly=false}={}){
  const environment=prelaunch?'prelaunch':mode;
  const options=services.map(service=>{
    let priceCents=null;
    if(!prelaunch){
      try{
        const value=price(service.service);
        if(Number.isSafeInteger(value)&&value>0)priceCents=value;
      }catch{} // Never substitute a test rate for an unavailable live price.
    }
    // Share only a public service choice. Never put document or address data in a link.
    return {...service,priceCents,...(priceCents===null?{}:{
      editorUrl:base+'/send?service='+service.service,
      uploadUrl:base+'/send?source=upload&service='+service.service,
    })};
  });
  return {
    name:'With Postage',mode:environment,currency:'USD',services:options,
    includes:['black-and-white printing','address sheet','envelope','USPS postage'],
    pricing:'One total per letter for 1 to '+MAX_PAGES+' content pages. Confirm the draft total before paying.',
    limits:{addresses:'50 U.S. states and DC only',recipients:1,maxPages:MAX_PAGES,maxBodyCharacters:MAX_BODY,
      maxSubjectCharacters:MAX_SUBJECT,maxPdfBytes:MAX_PDF,pdf:'Flattened, unlocked portrait US Letter (8.5 × 11 inches), no interactive fields, links or attachments.'},
    workflow:{
      accountRequired:false,apiKeyRequired:false,subscriptionRequired:false,minimumDepositCents:0,
      humanCheckoutRequired:true,agentCanPay:false,agentCanSend:false,
      agentCanCreateDraft:!readOnly&&options.some(s=>s.priceCents!==null),agentCanReadStatus:!readOnly&&!prelaunch,
      ...(readOnly||prelaunch?{}:{draftCostCents:0,unpaidReviewHours:48}),
      ...(!readOnly&&environment==='live'?{browserCheckoutStartHours:BROWSER_CHECKOUT_START_HOURS}:{}),
      ...(prelaunch?{}:{webEditor:{textPreviewOnDevice:true,pdfCheckOnDevice:true,uploadsOn:'Create draft'}}),
    },
    links:{docs:base+'/docs',mcp:base+'/mcp',openapi:base+'/openapi.json',instructions:base+'/llms.txt',
      ...(prelaunch?{}:{templates:base+'/letter-templates.json',samplePdf:base+'/sample-letter.pdf',faq:base+'/faq'}),
      ...(environment==='live'&&base==='https://withpostage.com'?{comparisonData:base+'/compare.json',chatGuide:base+'/ai-agent-mail'}:{}),
      composer:base+'/send',pricing:base+'/mailing-prices',privacy:base+'/privacy',support:base+'/support'},
  };
}

export const optionsSchema={
  type:'object', required:['name','mode','currency','services','includes','pricing','limits','workflow','links'],
  properties:{
    name:{type:'string'},mode:{type:'string',enum:['live','sandbox','stripe_test','prelaunch']},
    currency:{type:'string',enum:['USD']},
    services:{type:'array',items:{type:'object',required:['service','name','description','priceCents','tracking','electronicReturnReceipt'],
      properties:{service:{type:'string',enum:services.map(x=>x.service)},name:{type:'string'},description:{type:'string'},
        priceCents:{anyOf:[{type:'integer'},{type:'null'}],description:'Total per eligible letter in USD cents. Null means unavailable. Only live mode represents real prices.'},
        editorUrl:{type:'string',format:'uri',description:'Preview pasted text on-device before entering addresses. Opening the editor creates no draft.'},
        uploadUrl:{type:'string',format:'uri',description:'Choose a PDF and enter addresses in the browser for this service. Opening the link uploads nothing.'},
        tracking:{type:'boolean'},electronicReturnReceipt:{type:'boolean'}}}},
    includes:{type:'array',items:{type:'string'}},pricing:{type:'string'},
    limits:{type:'object'},workflow:{type:'object',properties:{
      accountRequired:{type:'boolean'},subscriptionRequired:{type:'boolean'},minimumDepositCents:{type:'integer',minimum:0},
      apiKeyRequired:{type:'boolean'},humanCheckoutRequired:{type:'boolean'},agentCanPay:{type:'boolean'},agentCanSend:{type:'boolean'},
      agentCanCreateDraft:{type:'boolean'},agentCanReadStatus:{type:'boolean'},webEditor:{type:'object'},
      unpaidReviewHours:{type:'integer',description:'Lifetime of the unpaid review link from draft creation, in hours.'},
      browserCheckoutStartHours:{type:'integer',description:'Time from live draft creation to open browser checkout, in hours. Issued payment sessions have their own deadlines.'},
    }},links:{type:'object'},
  },
};
