# /// script
# requires-python = ">=3.10"
# dependencies = ["mcp==2.3.0"]
# ///
"""Compare USPS letter prices via read-only MCP. No documents or addresses."""

import asyncio
import json
import sys

ORIGIN = "https://withpostage.com"
SERVICES = ("first_class", "certified", "certified_receipt")
SOURCES = {"text": ("editorUrl", "maxBodyCharacters"), "pdf": ("uploadUrl", "maxPdfBytes")}


def quote(menu, source):
    """Produce the same JSON fields as mailing-link.mjs <text|pdf> compare."""
    link, limit = SOURCES[source]
    workflow, limits = menu["workflow"], menu["limits"]
    deposit = workflow["minimumDepositCents"]
    if (menu["mode"] != "live" or menu["currency"] != "USD"
            or workflow["humanCheckoutRequired"] is not True
            or workflow["agentCanPay"] is not False or workflow["agentCanSend"] is not False
            or type(deposit) is not int or deposit < 0
            or any(type(limits[k]) is not int or limits[k] < 1 for k in ("maxPages", limit))):
        raise ValueError("Could not confirm live prices, limits and checkout requirements.")

    options, unavailable, prices = [], [], {}
    prefix = ORIGIN + ("/send?source=upload&service=" if source == "pdf" else "/send?service=")
    for service in SERVICES:
        # Exactly one matching row, regardless of how the server orders the results.
        (row,) = (item for item in menu["services"] if item["service"] == service)
        cents = row["priceCents"]
        if (row["tracking"] is not (service != "first_class")
                or row["electronicReturnReceipt"] is not (service == "certified_receipt")):
            raise ValueError("Could not confirm the service.")
        if cents is None:
            unavailable.append(service)
            continue
        if type(cents) is not int or cents <= 0 or row[link] != prefix + service:
            raise ValueError("Could not confirm the price or editor link.")
        prices[service] = cents
        options.append({"service": service, "priceCents": cents, "url": row[link]})
    if not options:
        raise ValueError("No live mailing prices available.")

    difference = None
    if "certified_receipt" in prices and "certified" in prices:
        difference = prices["certified_receipt"] - prices["certified"]
    return {
        "mode": "live", "currency": "USD", "source": source,
        "limits": {key: limits[key] for key in ("maxPages", limit)},
        "minimumDepositCents": deposit, "receiptDifferenceCents": difference,
        "options": options, "unavailable": unavailable,
        "draftCreated": False, "humanCheckoutRequired": True,
    }


async def compare_mailing_links(source):
    if source not in SOURCES:
        raise ValueError("Choose text or pdf.")
    from mcp import Client

    async with Client(ORIGIN + "/mcp/read-only", read_timeout_seconds=15) as client:
        result = await client.call_tool("get_mailing_options", {})
    if result.is_error or not result.structured_content:
        raise ValueError("Mailing options unavailable.")
    return quote(result.structured_content, source)


if __name__ == "__main__":
    if len(sys.argv) != 2 or sys.argv[1] not in SOURCES:
        sys.exit("Usage: uv run examples/mailing_links.py <text|pdf>")
    try:
        print(json.dumps(asyncio.run(compare_mailing_links(sys.argv[1]))))
    except ImportError:
        sys.exit("Run with uv or install mcp==2.3.0 in a Python 3.10+ environment.")
    except Exception:
        sys.exit("Could not confirm live prices. Check https://withpostage.com/mailing-prices.")
