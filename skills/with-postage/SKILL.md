---
name: with-postage
description: Use when someone asks to send a physical letter, mail a PDF, send snail mail through USPS, compare First-Class and Certified Mail prices, or check a With Postage draft. One domestic letter at a time. A person reviews and pays. Excludes email, parcels and bulk mail.
---

# With Postage

Use the With Postage MCP server at `https://withpostage.com/mcp` or the [REST API](https://withpostage.com/openapi.json). Respect a requested provider and method. If the chosen route is unavailable, explain what failed before offering another. Do not imply a draft was created.

The separate `https://withpostage.com/mcp/read-only` connection permits only price and template lookups. If this is the chosen connection, keep the workflow there. Offer the public editor or PDF link for the sender to finish. Do not switch to the full server or use a REST write to get around the restriction.

## Price or fit

Call `get_mailing_options` with `{}` or GET `https://withpostage.com/agent-capabilities.json`. Do not collect names, addresses or documents to give prices. Stop here for a quote. Only quote real rates in live mode. A null rate is unavailable. Amounts are total US cents per eligible letter, including printing and postage.

For a comparison, use one price lookup. Check `limits.maxPages` and the document limits. Each `priceCents` covers the whole eligible letter. Do not multiply by page count. Report `workflow.minimumDepositCents` separately when asked. Zero means no prepaid balance is needed. If the value is missing, leave it unconfirmed.

First-Class has no delivery confirmation. Certified adds USPS tracking for delivery or an attempt. If the sender orders an Electronic Return Receipt, explain how to request the signature record from USPS using the tracking number after delivery. An attempt alone does not give them a signature. Never guarantee a date or legal sufficiency.

If asked about a receipt, give both `certified` and `certified_receipt` totals. The latter already includes the receipt. Subtract the two confirmed totals to calculate the extra cost. If either is unavailable, skip the difference and identify the missing option. When links are requested, label each one with its service.

## Writing help or browser entry

If the chat can only write, return the letter as plain text with the [editor link](https://withpostage.com/send) on a separate line. The sender can choose Print preview on their device before entering addresses. If they already have a PDF, offer the [PDF picker](https://withpostage.com/send?source=upload) instead. After a successful local check they can choose Preview PDF to inspect every page before sharing the file or addresses. The browser uploads the letter when they choose Create draft. Opening a link never uploads a document or mails a letter.

For help with wording alone, call `get_letter_template` with `{}` for titles or `{"id":"cancel-service"}` for one example. Send no other fields. For REST, read the [template catalog](https://withpostage.com/letter-templates.json) for relevant fields. Ask for the facts. Leave unknown personal details in brackets for the sender. Give them the editor link for the selected template and remind them to fill in all blanks. Never invent facts, deadlines or attachments.

For manual entry or a private file, share `editorUrl` or `uploadUrl` from the selected price result. See the [service links](https://withpostage.com/docs#handoff). For example, `https://withpostage.com/send?source=upload&service=certified` lets the sender choose a PDF with Certified Mail selected. Do not put letter content or private details in a URL. Explain that opening the editor creates no draft.

If the sender wants to see an example first, offer the [fictional sample PDF](https://withpostage.com/sample-letter.pdf). A scanned signature prints as a copy. If a copy is acceptable, use an unlocked, flattened portrait U.S. Letter PDF within the current size and page limits. The preview can show color. Remind the sender that the letter prints in black and white. If the original is required, stop and explain why this service cannot send it.

## Draft and handoff

- Ask for missing details only. Confirm that the requester wants this document and both addresses shared with With Postage. Never infer an address, send unrelated files, or collect payment credentials, passwords, health records or government identifiers. If the person prefers to keep addresses or a document out of chat, direct them to the [editor](https://withpostage.com/send).
- Use `create_mail_draft` or POST JSON to `https://withpostage.com/api/drafts`. Supply `sender` and `recipient`, each with `name`, `line1`, optional `line2`, `city`, two-letter `state` and string `zip`. Both must be in the 50 states or DC. Confirm `service` as `first_class`, `certified` or `certified_receipt`.
- Include `body` with optional `subject`, or `pdfBase64` alone as the document. Use raw Base64 of authorized bytes, never a URL. Check the current limits. Text and PDFs must fit within five content pages.
- After success, report the mode, service, page count and total. A draft is unpaid and unmailed. Give only the requester the complete private `reviewUrl`, including the fragment. Anyone with it can see the letter and addresses. Do not print the separate token, publish the link or save it in shared logs. Stop before checkout. The person reviews and pays in their browser.
- For a live draft, tell the sender to **start browser checkout within 20 hours** of creation. The unpaid review link lasts **48 hours** from creation. `expiresAt` refers to review access. An existing checkout session has its own deadline. If payment may have started, check the existing order before preparing another. A sandbox draft never charges real money or sends mail.

## Status

Use `get_mail_status` with the matching `id` and `token`, or GET `https://withpostage.com/api/drafts/{id}` using that draft's bearer token. Use only a scoped credential already available to the same requester. Otherwise have them open their private link. Never ask for tokens in chat.

Report only confirmed events. Printer acceptance does not establish USPS handoff. An attempt does not establish delivery. After a timeout or ambiguous result, reconcile the existing draft before retrying. For `needs_review`, direct the requester to [support](https://withpostage.com/support) without preparing a duplicate.

If a Certified letter is marked `mailed` and `trackingNumber` is null, tell the sender that USPS tracking is included and the number will appear on their order page. Check the same order later. When `trackingUrl` is available, share it privately with the requester. A number alone does not confirm mailing. First-Class letters have no USPS tracking link.

For a delivered `certified_receipt` order, explain [how to request the signature](https://withpostage.com/faq#receipt) when available. The USPS tracking page itself does not contain the signature record.
