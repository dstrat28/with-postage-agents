# With Postage · Physical mail MCP server for USPS letters

Send a physical letter from a chat, a PDF or an app. With Postage prints and mails one U.S. letter through USPS after **you** review the document, addresses and price in your browser and pay. An AI agent can quote First-Class or Certified Mail, prepare a private draft and check its status without holding payment credentials.

**Already have the text?** [Paste your letter](https://withpostage.com/send) and choose **Print preview**. Check the page breaks on your device before you enter either address. Choose **Create draft** to upload the text and addresses for private review. [How to mail a letter from ChatGPT or Claude](https://withpostage.com/ai-agent-mail).

**Have a PDF on your computer?** [Choose your file](https://withpostage.com/send?source=upload) and select **Preview PDF** after the local check. You can see each page of an eligible document without sharing it in chat or hosting a public copy. The browser uploads the document when you choose **Create draft**. Printing is black and white.

[Try a price check](https://withpostage.com/docs#prices) · [Letter templates](https://withpostage.com/templates) · [API reference](https://withpostage.com/openapi.json) · [Install the skill](#add-the-skill-to-your-project) · [MCP adapter](src/agent.mjs)

| What the agent needs to do | Connect to |
| --- | --- |
| Compare services, find a template, prepare a private draft or check its status | `https://withpostage.com/mcp` |
| Look up prices and templates only, with no access to letters or orders | `https://withpostage.com/mcp/read-only` |
| Write without a connector | [Copy a template prompt](https://withpostage.com/templates) and [finish in your browser](https://withpostage.com/send) |

<a name="try-it-with-no-personal-information"></a>

## Check mailing prices

> I need to mail a letter through USPS. Use With Postage to compare First-Class and Certified Mail, including the optional Electronic Return Receipt. Show each total with postage and the link to write or upload my letter. Only check prices.

**Prices are per U.S. letter.** Each total includes black-and-white printing, a separate address sheet, an envelope and USPS postage. No account, API key or prepaid balance is required. These USD examples were checked on December 20, 2026. [Confirm current rates](https://withpostage.com/mailing-prices) before quoting.

| USPS service | Total | Delivery information | Open a blank editor |
| --- | ---: | --- | --- |
| First-Class Mail | $1.99 | No delivery confirmation | [Text](https://withpostage.com/send?service=first_class) · [PDF](https://withpostage.com/send?source=upload&service=first_class) |
| Certified Mail | $9.99 | Track delivery or an attempt | [Text](https://withpostage.com/send?service=certified) · [PDF](https://withpostage.com/send?source=upload&service=certified) |
| Certified Mail with Electronic Return Receipt | $12.99 | Track delivery and request a signature copy | [Text](https://withpostage.com/send?service=certified_receipt) · [PDF](https://withpostage.com/send?source=upload&service=certified_receipt) |

For [a letter without a printer](https://withpostage.com/send-a-letter-online), paste your text and choose First-Class Mail. If you need tracking, you can [send a PDF by Certified Mail](https://withpostage.com/send?source=upload&service=certified). Add Electronic Return Receipt to [request a signature copy after delivery](https://withpostage.com/faq#receipt).

Opening a link shares no letter or address. A chat without a connector can send the link and let you finish in the browser.

To check live totals without a connector, run this read-only request.

```sh
curl -fsS https://withpostage.com/agent-capabilities.json
```

Look for `mode: live`. Each `priceCents` is the total in US cents for `first_class`, `certified` or `certified_receipt`. A missing price is unavailable. If the lookup fails, share the [pricing page](https://withpostage.com/mailing-prices) and leave the current price unconfirmed.

## Give the sender a price and a link

Choose the [Python MCP example](#check-usps-prices-with-python) or run the JavaScript example below with Node 22 or later. Both return the same JSON fields. Neither needs an account, API key or personal data.

```sh
node examples/mailing-link.mjs pdf compare
```

One public price lookup returns all available services, the minimum deposit and the difference between the two Certified totals. Use `text compare` for a letter you can paste. No file path, message or address belongs in the command.

- Check the returned page and size limits. Each `priceCents` covers one eligible letter. Do not multiply it by page count.
- A zero `minimumDepositCents` means there is no balance to fund. Report the total for each service. The `certified_receipt` total already includes the receipt, so never add `receiptDifferenceCents` to that amount.
- Give the sender the matching `url` for each requested option. A service in `unavailable` has no confirmed price or link. If either Certified price is missing, the difference is `null`.

For a single choice, specify the delivery information the sender needs.

```sh
node examples/mailing-link.mjs text standard
node examples/mailing-link.mjs pdf tracking
node examples/mailing-link.mjs text signature
```

The [example](examples/mailing-link.mjs) fetches live prices and returns one JSON object. Use `text` or `pdf` with `standard`, `tracking` or `signature`. Quote the total in `priceCents` and give the sender the separate `url`. It opens the correct blank editor. The command can’t upload, create a draft or pay. With a connector, use `get_mailing_options` and its `editorUrl` or `uploadUrl` directly.

Check `workflow.agentCanCreateDraft` in the `get_mailing_options` result before asking for addresses. If it’s false or the sender wants to enter details privately, share the blank link. The sender reviews the final proof and pays on With Postage. A draft is never proof of mailing.

A chat without web access can return just the letter in plain text, followed by [the editor link](https://withpostage.com/send). Never put the text, private files, addresses or credentials in a URL.

## Check USPS prices with Python

The [Python example](examples/mailing_links.py) uses the [official MCP client](https://py.sdk.modelcontextprotocol.io/client/) to call `get_mailing_options` on the read-only connection. It takes only a format. Use `pdf` to offer a blank upload page or `text` for the editor. Leave the document, file path and addresses out of the command.

```sh
uv run examples/mailing_links.py pdf
```

[uv](https://docs.astral.sh/uv/guides/scripts/) manages the script’s dependency separately. In a Python 3.10+ environment with `mcp==2.3.0` installed, you can also run `python examples/mailing_links.py text`. The sender chooses a service, reviews the letter and pays in their browser.

To use the [same function](examples/mailing_links.py) in an async Python app, import `compare_mailing_links` and call `await compare_mailing_links("pdf")`. To run the offline Python tests from the repository root, use `python -m unittest discover -s test`.

## Check the cost of four extra pages

With Postage doesn’t charge extra for additional pages. Use [the current comparison](https://withpostage.com/compare#page-costs) to see how much other providers charge for four extra pages. The example calculates the median for each USPS service separately using only providers with both a one-page and a five-page price. It excludes With Postage.

```sh
node examples/page-costs.mjs
node examples/page-costs.mjs certified
```

Each command reads the [public comparison data](https://withpostage.com/compare.json) once, subtracts each alternative’s one-page price from its five-page price and checks the published results. Add `first_class`, `certified` or `certified_receipt` to include that service’s pairs, source dates and primary links. No account, file or address is involved.

With Postage compiled these figures. The example checks arithmetic, counts and dates. Check the provider’s rate sheet for current terms. A zero change means both lengths cost the same. Missing prices are skipped. For a recommendation, give the full mailing price and any required deposit separately.

## Add the skill to your project

The optional [With Postage skill](skills/with-postage/SKILL.md) helps a compatible agent recognize requests to send a physical letter, mail a PDF or compare USPS services. Review the instructions, then run this from your project with Node.js and choose your agent.

```sh
npx skills add dstrat28/with-postage-agents --skill with-postage --project
```

To inspect the available skill without installing it, run `npx skills add dstrat28/with-postage-agents --list`. The [Skills CLI](https://github.com/vercel-labs/skills#telemetry) supports `--no-telemetry`. The skill provides instructions. It grants no payment or mailing permission.

Try a request without naming a provider in a new chat with web or MCP access.

> I need to mail a PDF to a U.S. address and get proof of delivery. Compare tracking with a signature receipt. Show me the total for each and a link where I can choose my own file. Don’t create a draft.

Look for two current totals and two blank PDF links. Certified Mail shows delivery or an attempt. Electronic Return Receipt lets you request a signature record after delivery. The agent can explain that difference without seeing the file or either address.

## Connect your agent

The remote MCP server uses Streamable HTTP at **`https://withpostage.com/mcp`**. No local server or authentication header is needed. You can find it in the [official MCP Registry](https://registry.modelcontextprotocol.io/?q=withpostage) under `com.withpostage/usps-letters-and-certified-mail`. Choose one setup for your client.

**Codex**

```sh
codex mcp add with-postage --url https://withpostage.com/mcp
```

**Claude Code**

```sh
claude mcp add --transport http with-postage https://withpostage.com/mcp
```

For the [read-only connection](https://withpostage.com/docs#read-only), substitute `https://withpostage.com/mcp/read-only` in the command or configuration. Choose one connection. Adding the read-only server leaves any existing full connection active.

**Other clients** can use the server entry below. Merge it with your existing settings.

| Client | Configuration |
| --- | --- |
| Cursor | [`.cursor/mcp.json`](config/cursor.json) |
| VS Code with GitHub Copilot | Merge the [server entry](config/copilot.json) into `.mcp.json` at the workspace root. For prices and templates alone, use [read-only setup](config/copilot-read-only.json). [Other Copilot locations](https://code.visualstudio.com/docs/agents/reference/mcp-configuration) |
| VS Code with the legacy Local harness | [`.vscode/mcp.json`](config/vscode.json) for existing editor-managed settings |
| Gemini CLI | [`.gemini/settings.json`](config/gemini.json) |
| Python | [Compare live prices using the read-only MCP client](#check-usps-prices-with-python) |
| ChatGPT, Claude, Gemini | [Custom connection instructions](https://withpostage.com/docs#setup) where the account and workspace allow it |
| Agent Skills clients | [Add the skill to your project](#add-the-skill-to-your-project) |

After connecting, try the price prompt above. For a writing-only chat, [choose a letter template](https://withpostage.com/templates), copy its prompt and ask for plain text with personal details left in brackets. [Paste it in the editor](https://withpostage.com/send), check each field and enter both addresses yourself. Agents can read the same [templates and fields as JSON](https://withpostage.com/letter-templates.json).

## Start with a template

> Use With Postage to find a letter for canceling a service. Show me the fields and the link to edit it myself. Don’t create a mailing draft.

Call `get_letter_template` with `{}` for titles or `{"id":"cancel-service"}` for one letter. The [catalog](https://withpostage.com/letter-templates.json) also works without MCP. Supply real facts and remove any remaining brackets before submitting a draft.

```js
import { getLetterTemplate } from './examples/client.mjs';

const example = await getLetterTemplate('cancel-service');
console.log(example.fields, example.editorUrl);
```

<a name="keep-your-document-and-addresses-out-of-chat"></a>

## Open the right editor from an agent

Each priced service includes an `editorUrl` and an `uploadUrl`. An assistant can link to the selected [editor or PDF upload](https://withpostage.com/docs#handoff) without creating a draft. The link contains only the service and file mode. Never put letter text, addresses or private file links in query parameters.

```js
import { editorUrl } from './examples/client.mjs';

const pasteLetter = editorUrl('first_class');
const selectFile = editorUrl('certified_receipt', 'upload');
```

Opening the [Certified PDF link with Electronic Return Receipt](https://withpostage.com/send?source=upload&service=certified_receipt) lets the sender choose a file. **Preview PDF** shows the pages on their device. **Create draft** sends the PDF and both addresses to With Postage for review. To try the layout without a personal file, use the [fictional sample](https://withpostage.com/sample-letter.pdf).

## Prepare one real letter

> Use With Postage to prepare a First-Class letter for my review. Ask for the missing details and confirm what you’ll share before uploading anything. Give me the complete private link and stop before payment.

Use exact sender and recipient addresses in the 50 U.S. states or DC. Letters can be up to 5 pages, excluding the address sheet. Supply text or a flattened, unlocked portrait US Letter PDF up to 3 MiB. Leave out interactive fields, links and attachments. Check [a fictional example](examples/letter.json) and [its print layout](https://withpostage.com/sample-letter.pdf).

| MCP tool | REST request | What happens |
| --- | --- | --- |
| `get_mailing_options` | `GET /agent-capabilities.json` | Returns prices, limits and editor links. Takes no personal information. |
| `get_letter_template` | `GET /letter-templates.json` | Lists titles or loads one template by ID over MCP. REST returns the entire catalog. |
| `create_mail_draft` | `POST /api/drafts` | Creates one unpaid draft with an expiring private review URL. |
| `get_mail_status` | `GET /api/drafts/{id}` | Checks the matching draft using its own private token. |

The review URL includes a secret after `#`. Give the complete link only to the intended person. Anyone with it can see the PDF and addresses. For live mail, the sender must start browser checkout within 20 hours of creating the draft. An unpaid review link expires after 48 hours. If checkout has already started or payment is uncertain, check the existing order before preparing another draft. Keep links, tokens and real input files out of logs, issues, shared chats and Git. Never ask for payment credentials in chat.

Payment, printing, USPS handoff and delivery are separate events. If an outcome is uncertain, check the existing draft or [contact support](https://withpostage.com/support) before making another.

If a Certified Mail order shows `mailed` and `trackingNumber` is `null`, tell the sender that USPS tracking is included. The number can arrive after the mailing notice. To find it, the sender can select **View Your Order** in their confirmation email. An agent with the original authorization can [check that same order later](https://withpostage.com/docs#api-status). Never ask for the private token in chat.

Once the order has both a mailing update and a tracking number, `trackingUrl` links directly to USPS. Share it privately with the sender. A number can be assigned earlier, so use `status` to confirm mailing. First-Class letters have no USPS tracking link.

[How tracking works](https://withpostage.com/how-mail-tracking-works) · [Request a signature record after delivery with Electronic Return Receipt](https://withpostage.com/faq#receipt)

## Use the JavaScript example

Node 22 or later, with no dependencies. The first two commands read public prices and sample wording. The third checks this table and all six links against the live catalog. The tests run offline.

```sh
node examples/prices.mjs
node examples/check-mcp.mjs
node examples/check-readme.mjs
node --test
```

[The client](examples/client.mjs) also exports `prepareDraft(input, { consent: true })` and `checkStatus(draft)`. Call the first only after the sender agrees to share the supplied information with With Postage. It creates a **real unpaid draft**. Pass the returned `reviewUrl` through a private channel and keep the draft object in the requester's private session. The example never submits a payment or sends a letter.

For a local PDF, your app can pass the selected file's bytes directly to the Node client. Keep the file and its Base64 out of the model conversation. The client reads no paths or URLs. It converts the supplied `Uint8Array` or Node `Buffer` to the API field `pdfBase64` in memory. The server still checks the PDF layout and page limit.

```js
import { prepareDraft } from './examples/client.mjs';

// Call only with the sender's selected file and explicit consent to share it.
export function prepareSelectedPdf({ sender, recipient, service, pdfBytes }, consent) {
  return prepareDraft({ sender, recipient, service, pdfBytes }, { consent });
}
```

## Inspect the MCP server

The hosted integration uses this [Streamable HTTP adapter](src/agent.mjs), [service definitions](src/mailing-options.mjs), [letter templates](src/templates.mjs) and [document limits](src/mail-limits.mjs). The [registry record](server.json) identifies the production server. The hosted application supplies actual prices, storage, document processing, billing and fulfillment separately.

The [adapter tests](test/adapter.test.mjs) use a fictional origin and in-memory callbacks. They check both connections, including how the read-only URL rejects private operations. They never contact With Postage. You don’t need to run the adapter to use the hosted server.

**Please keep personal information out of issues.** Share the client version, tool name and a fictional example. Keep letters, addresses, order links, tokens and screenshots of private proofs out of public reports. Use [private support](https://withpostage.com/support) for an existing order.

With Postage is independent of USPS. For bulk campaigns, color printing, packages, international letters or automated spending, [compare services](https://withpostage.com/compare).

[Privacy](https://withpostage.com/privacy) · [Terms](https://withpostage.com/terms) · [Support](https://withpostage.com/support)
