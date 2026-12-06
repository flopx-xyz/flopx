import json
import unittest

from flopx import Flopx, FlopxError

INDEX = {"updatedAt": "2026-12-06T05:00:00.000Z", "gpus": [
    {"gpu": "H100_SXM", "label": "H100 SXM", "index": 2.88, "available": 99},
    {"gpu": "RTX4090", "label": "RTX 4090", "index": 0.42, "available": None},
]}


def fake(routes, calls):
    def send(method, url, headers, body):
        calls.append((method, url, headers, body))
        status, out = routes.get((method, url.split("?")[0].replace("https://flopx.xyz", "")), (404, {"error": "not found"}))
        return status, (out if isinstance(out, bytes) else json.dumps(out).encode())
    return send


class FlopxTest(unittest.TestCase):
    def client(self, routes, **kw):
        self.calls = []
        return Flopx(transport=fake(routes, self.calls), **kw)

    def test_price_and_quote(self):
        c = self.client({("GET", "/v1/index"): (200, INDEX)})
        self.assertEqual(c.price("h100_sxm"), 2.88)
        self.assertEqual(c.quote("H100_SXM", 8, 24), {"gpu": "H100_SXM", "usd": 552.96, "perGpuHour": 2.88, "rentableNow": 99, "updatedAt": INDEX["updatedAt"]})
        self.assertIsNone(c.quote("RTX4090", 1, 1)["rentableNow"])
        with self.assertRaises(FlopxError) as e:
            c.price("NOPE")
        self.assertEqual(e.exception.status, 404)

    def test_query_string_and_headers(self):
        c = self.client({("GET", "/v1/report"): (200, {"gpus": []}), ("GET", "/v1/history/H100_SXM"): (200, {"points": []})}, api_key="k1", base_url="https://flopx.xyz/")
        c.report(to="2026-12-06", days=3)
        c.report()
        c.history("H100_SXM", "30d")
        self.assertEqual([u for _, u, _, _ in self.calls], [
            "https://flopx.xyz/v1/report?to=2026-12-06&days=3", "https://flopx.xyz/v1/report", "https://flopx.xyz/v1/history/H100_SXM?range=30d"])
        self.assertEqual(self.calls[0][2]["x-api-key"], "k1")
        self.assertNotIn("content-type", self.calls[0][2])

    def test_errors_carry_status_and_body(self):
        c = self.client({("GET", "/v1/report"): (400, {"error": "to is a day"}), ("GET", "/v1/status"): (502, b"<html>bad gateway</html>")})
        with self.assertRaises(FlopxError) as e:
            c.report(to="soon")
        self.assertEqual((e.exception.status, str(e.exception), e.exception.body), (400, "to is a day", {"error": "to is a day"}))
        with self.assertRaises(FlopxError) as e:
            c.status()
        self.assertEqual((e.exception.status, str(e.exception), e.exception.body), (502, "HTTP 502", None))

    def test_alerts_and_ask_send_json(self):
        c = self.client({("POST", "/v1/alerts"): (200, {"id": "a1"}), ("DELETE", "/v1/alerts/a%2F1"): (200, {"ok": True}), ("POST", "/v1/ask"): (200, {"answer": "x"})}, api_key="k")
        self.assertEqual(c.alerts.create("H100_SXM", "https://example.com/hook", below=2.5), {"id": "a1"})
        self.assertEqual(json.loads(self.calls[0][3]), {"gpu": "H100_SXM", "webhook": "https://example.com/hook", "below": 2.5})
        self.assertEqual(self.calls[0][2]["content-type"], "application/json")
        with self.assertRaises(ValueError):
            c.alerts.create("H100_SXM", "https://example.com/hook")
        with self.assertRaises(ValueError):
            c.alerts.create("H100_SXM", "https://example.com/hook", below=1, above=2)
        c.alerts.delete("a/1")
        c.ask("cheapest H100?")
        self.assertEqual(json.loads(self.calls[-1][3]), {"question": "cheapest H100?"})


if __name__ == "__main__":
    unittest.main()
