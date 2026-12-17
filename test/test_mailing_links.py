"""Offline price and editor checks. Run python -m unittest discover -s test."""

import asyncio
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

from examples.mailing_links import compare_mailing_links, quote


def menu():
    return {
        "mode": "live", "currency": "USD",
        "workflow": {"minimumDepositCents": 0, "humanCheckoutRequired": True,
                     "agentCanPay": False, "agentCanSend": False},
        "limits": {"maxPages": 5, "maxPdfBytes": 3145728, "maxBodyCharacters": 12000},
        "services": [
            {"service": service, "priceCents": price,
             "tracking": service != "first_class", "electronicReturnReceipt": service == "certified_receipt",
             "editorUrl": "https://withpostage.com/send?service=" + service,
             "uploadUrl": "https://withpostage.com/send?source=upload&service=" + service}
            for service, price in [("certified_receipt", 1274), ("first_class", 347), ("certified", 1043)]
        ],
    }


class MailingLinks(unittest.TestCase):
    def test_one_public_call_for_each_format(self):
        for source, size, prefix in [("text", "maxBodyCharacters", ""), ("pdf", "maxPdfBytes", "source=upload&")]:
            client = MagicMock()
            lookup = AsyncMock(return_value=SimpleNamespace(is_error=False, structured_content=menu()))
            client.return_value.__aenter__.return_value.call_tool = lookup
            with patch.dict("sys.modules", mcp=SimpleNamespace(Client=client)):
                result = asyncio.run(compare_mailing_links(source))
            client.assert_called_once_with("https://withpostage.com/mcp/read-only", read_timeout_seconds=15)
            lookup.assert_awaited_once_with("get_mailing_options", {})
            self.assertEqual(result["options"], [
                {"service": s, "priceCents": p, "url": "https://withpostage.com/send?" + prefix + "service=" + s}
                for s, p in [("first_class", 347), ("certified", 1043), ("certified_receipt", 1274)]
            ])
            self.assertEqual(result["receiptDifferenceCents"], 231)
            self.assertEqual(result["limits"], {"maxPages": 5, size: menu()["limits"][size]})
            self.assertEqual(result["minimumDepositCents"], 0)
            self.assertFalse(result["draftCreated"])
            self.assertTrue(result["humanCheckoutRequired"])

    def test_unavailable_does_not_become_free(self):
        item = menu()
        item["services"][0]["priceCents"] = None
        del item["services"][0]["uploadUrl"]
        result = quote(item, "pdf")
        self.assertEqual(result["unavailable"], ["certified_receipt"])
        self.assertEqual(len(result["options"]), 2)
        self.assertIsNone(result["receiptDifferenceCents"])
        for row in item["services"]:
            row["priceCents"] = None
        with self.assertRaises(ValueError):
            quote(item, "pdf")

    def test_unverified_values_and_ambiguous_rows_stop_the_quote(self):
        for field, value in [("mode", "sandbox"), ("currency", "EUR")]:
            with self.assertRaises(ValueError):
                quote({**menu(), field: value}, "text")
        for field, value in [("priceCents", True), ("priceCents", 0), ("priceCents", "999"),
                             ("uploadUrl", "https://example.org/"), ("tracking", False),
                             ("electronicReturnReceipt", False)]:
            item = menu()
            item["services"][0][field] = value
            with self.assertRaises(ValueError):
                quote(item, "pdf")
        for field, value in [("minimumDepositCents", -1), ("humanCheckoutRequired", False),
                             ("agentCanPay", True), ("agentCanSend", True)]:
            item = menu()
            item["workflow"][field] = value
            with self.assertRaises(ValueError):
                quote(item, "pdf")
        for rows in [menu()["services"][:-1], menu()["services"] * 2]:
            with self.assertRaises(ValueError):
                quote({**menu(), "services": rows}, "pdf")

    def test_tool_errors_and_missing_data_cannot_produce_a_quote(self):
        for error, data in [(True, menu()), (False, None)]:
            client = MagicMock()
            lookup = AsyncMock(return_value=SimpleNamespace(is_error=error, structured_content=data))
            client.return_value.__aenter__.return_value.call_tool = lookup
            with patch.dict("sys.modules", mcp=SimpleNamespace(Client=client)):
                with self.assertRaises(ValueError):
                    asyncio.run(compare_mailing_links("text"))

    def test_a_file_path_never_reaches_the_client(self):
        client = MagicMock()
        with patch.dict("sys.modules", mcp=SimpleNamespace(Client=client)):
            with self.assertRaises(ValueError):
                asyncio.run(compare_mailing_links("letter.pdf"))
        client.assert_not_called()
