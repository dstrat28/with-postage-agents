export const templates=[
 ['Cancel a service', 'Dear [Company],\n\nPlease cancel my [service or plan] for account ending in [last four digits] on [date] and stop recurring charges after that date.\n\nPlease confirm the cancellation date and let me know if I owe a balance or am due a refund.\n\nThank you,\n[Your name]', 'cancel-service'],
 ['Request a refund', 'Dear [Company],\n\nPlease refund [amount] for [item or service], purchased on [date] (order [order number]).\n\n[Explain why you’re requesting a refund.] Let me know if you need a receipt or other documentation.\n\nThank you,\n[Your name]', 'request-refund'],
 ['Request a repair', 'Dear [Name],\n\nPlease repair [issue] at [address and unit]. I first noticed it on [date]. [Describe how the issue affects you.]\n\nPlease let me know when you can inspect or repair it. Contact me at [phone or email] to arrange access.\n\nThank you,\n[Your name]', 'request-repair'],
 ['Update a mailing address', 'Dear [Name or organization],\n\nPlease update the mailing address for [account or reference number] starting [date].\n\nPrevious address:\n[Previous mailing address]\n\nNew address:\n[New mailing address]\n\nPlease confirm once the new address is on file.\n\nThank you,\n[Your name]', 'change-address'],
 ['Send a thank-you note', 'Dear [Name],\n\nThank you for [what they did]. I especially appreciated [a specific detail] because [why it mattered].\n\nWith thanks,\n[Your name]', 'thank-you'],
 ["Dispute a charge", "Dear [Company],\n\nI’m writing about a charge of [amount] dated [date] on [account or invoice reference]. I believe it’s incorrect because [reason].\n\nPlease review the charge and let me know whether you’ll correct it or need more information.\n\nThank you,\n[Your name]", "dispute-charge"],
 ["File a warranty claim", "Dear [Company],\n\nI’m requesting warranty service for [product and model], purchased on [date] (order [order number]). The issue is [describe the problem and when it started].\n\nPlease tell me the next steps for repair or replacement and what documentation you need.\n\nThank you,\n[Your name]", "warranty-claim"],
 ["Request an overdue payment", "Dear [Name],\n\nI’m following up on invoice [invoice number] for [work or goods]. The balance of [amount] was due on [date].\n\nPlease send payment by [requested date], or let me know if you have a question or need a copy of the invoice.\n\nThank you,\n[Your name]", "overdue-payment"],
 ["Give move-out notice", "Dear [Landlord or property manager],\n\nI’m giving written notice that I plan to move out of [address and unit] on [date].\n\nPlease confirm that you received this notice and let me know how to arrange the final walkthrough and return the keys. My forwarding address is [forwarding address].\n\nThank you,\n[Your name]", "move-out-notice"],
 ["Request a security deposit refund", "Dear [Landlord or property manager],\n\nI moved out of [address and unit] on [date]. I paid a security deposit of [amount]. Please send the remaining deposit and an itemized explanation of any deductions to [forwarding address].\n\nPlease let me know when I can expect a response.\n\nThank you,\n[Your name]", "security-deposit-refund"],
 ["Request a copy of records", "Dear [Name or records office],\n\nPlease send me a copy of [specific records], covering [dates or reference number]. If possible, send the records to [preferred address or email].\n\nPlease let me know if you need identification or authorization, or if there is a fee, before processing this request.\n\nThank you,\n[Your name]", "request-records"],
 ["Resign from a job", "Dear [Manager],\n\nI’m resigning from my role as [role] at [company]. My last day will be [date].\n\nThank you for [something you appreciated]. Before I leave, I can help hand over [projects or responsibilities].\n\nBest,\n[Your name]", "resignation-letter"],
 ["Send a sympathy note", "Dear [Name],\n\nI’m so sorry about [loss]. I’ve been thinking of you. [Share a short memory or something you appreciated about the person, if it feels right.]\n\nThere’s no need to reply. [If you’d like, offer one specific thing you can do to help.]\n\nWith love,\n[Your name]", "sympathy-note"],
];
export const templateGroups = [
 ['Accounts and billing', ['cancel-service','request-refund','dispute-charge','warranty-claim','overdue-payment']],
 ['Housing', ['request-repair','move-out-notice','security-deposit-refund']],
 ['Work and paperwork', ['change-address','request-records','resignation-letter']],
 ['Personal notes', ['thank-you','sympathy-note']],
].map(([label, slugs])=>[label, slugs.map(slug=>templates.findIndex(([, ,id])=>id===slug))]);

// All consumers use the same letter wording, stable slugs and editable fields.
export function templateCatalog(base){
 return {
  instructions:'Use these as starting points. Confirm the facts, replace or remove every bracketed field and show the wording to the sender. Never invent names, addresses, deadlines or enclosures. A template does not create a draft. Get permission before sharing a document or addresses with With Postage.',
  templates:templateGroups.flatMap(([category,ids])=>ids.map(i=>{
   const [title,body,id]=templates[i];
   return {id,category,title,body,fields:[...new Set(body.match(/\[[^\]\n]+\]/g))],
    previewUrl:base+'/templates#'+id,editorUrl:base+'/send?template='+id};
  })),
 };
}

export function writingPrompt([title,body]){
 return `Help me adapt this With Postage template, “${title}”, into a short letter for USPS. Ask only for non-sensitive facts you need. Keep personal details in brackets for me to fill in later. Don’t invent facts, dates or enclosures. Return plain text only. I’ll enter addresses and review it myself. Do not upload, pay or send anything.\n\n${body}`;
}
