"""FLOPX: a thin client over https://flopx.xyz/v1, the open GPU-hour price index.

Standard library only. Every read works without an API key.

    from flopx import Flopx
    flopx = Flopx()
    flopx.price("H100_SXM")          # USD per GPU-hour
    flopx.quote("H100_SXM", 8, 24)   # cost of 8 GPUs for a day
"""

from __future__ import annotations

import json
import urllib.error
import urllib.request
from typing import Any, Callable, Dict, Optional, Tuple
from urllib.parse import quote as _q, urlencode

__version__ = "0.1.1"
__all__ = ["Flopx", "FlopxError", "__version__"]

# (method, url, headers, body) -> (status, raw response body)
Transport = Callable[[str, str, Dict[str, str], Optional[bytes]], Tuple[int, bytes]]


class FlopxError(Exception):
    """An API error. `status` is the HTTP status, `body` the decoded response (or None)."""

    def __init__(self, status: int, message: str, body: Any = None):
        super().__init__(message)
        self.status = status
        self.body = body


def _urllib_transport(timeout: float) -> Transport:
    def send(method: str, url: str, headers: Dict[str, str], body: Optional[bytes]) -> Tuple[int, bytes]:
        req = urllib.request.Request(url, data=body, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.status, r.read()
        except urllib.error.HTTPError as e:
            return e.code, e.read()
        except urllib.error.URLError as e:
            raise FlopxError(0, f"network error: {e.reason}") from e

    return send


class _Alerts:
    """Price and availability alerts. They need an API key."""

    def __init__(self, client: "Flopx"):
        self._c = client

    def list(self) -> dict:
        return self._c._req("/v1/alerts")

    def create(self, gpu: str, webhook: str, *, below: Optional[float] = None, above: Optional[float] = None,
               available_above: Optional[int] = None, available_below: Optional[int] = None) -> dict:
        """One condition per alert. gpu is a GPU id, or IDX_COMPUTE / IDX_DATACENTER / IDX_CONSUMER (below / above only)."""
        cond = {"below": below, "above": above, "availableAbove": available_above, "availableBelow": available_below}
        cond = {k: v for k, v in cond.items() if v is not None}
        if len(cond) != 1:
            raise ValueError("give exactly one of below, above, available_above, available_below")
        return self._c._req("/v1/alerts", method="POST", body={"gpu": gpu, "webhook": webhook, **cond})

    def delete(self, alert_id: str) -> dict:
        return self._c._req("/v1/alerts/" + _q(alert_id, safe=""), method="DELETE")


class Flopx:
    """Client for the FLOPX API.

    api_key   optional, from https://flopx.xyz/account (higher limits, alerts)
    base_url  default https://flopx.xyz
    timeout   seconds, for the built-in transport
    transport replace the HTTP layer: (method, url, headers, body) -> (status, bytes)
    """

    def __init__(self, api_key: Optional[str] = None, base_url: str = "https://flopx.xyz", timeout: float = 20,
                 transport: Optional[Transport] = None):
        self._base = base_url.rstrip("/")
        self._key = api_key
        self._send = transport or _urllib_transport(timeout)
        self.alerts = _Alerts(self)

    def _req(self, path: str, method: str = "GET", body: Any = None, params: Optional[dict] = None) -> Any:
        if params:
            params = {k: v for k, v in params.items() if v is not None}
            if params:
                path += "?" + urlencode(params)
        headers = {"accept": "application/json", "user-agent": f"flopx-python/{__version__}"}
        if self._key:
            headers["x-api-key"] = self._key
        data = None
        if body is not None:
            headers["content-type"] = "application/json"
            data = json.dumps(body).encode()
        status, raw = self._send(method, self._base + path, headers, data)
        try:
            out = json.loads(raw.decode("utf-8")) if raw else None
        except ValueError:
            out = None
        if not 200 <= status < 300:
            msg = out.get("error") if isinstance(out, dict) else None
            raise FlopxError(status, msg or f"HTTP {status}", out)
        return out

    def _find(self, idx: dict, gpu: str) -> dict:
        want = gpu.upper()
        for g in idx["gpus"]:
            if g["gpu"] == want:
                return g
        raise FlopxError(404, f"unknown gpu {gpu}")

    def index(self) -> dict:
        """The live index: one price per GPU-hour for every GPU."""
        return self._req("/v1/index")

    def gpus(self) -> dict:
        """Every GPU the index knows: id, label, VRAM, tier."""
        return self._req("/v1/gpus")

    def gpu(self, gpu: str) -> dict:
        """One GPU from the live index, e.g. "H100_SXM"."""
        return self._find(self.index(), gpu)

    def price(self, gpu: str) -> float:
        """USD per GPU-hour right now."""
        return self.gpu(gpu)["index"]

    def quote(self, gpu: str, gpus: int, hours: float) -> dict:
        """Cost in USD of running `gpus` GPUs for `hours` hours at the index price."""
        idx = self.index()
        g = self._find(idx, gpu)
        return {"gpu": g["gpu"], "usd": round(g["index"] * gpus * hours, 2), "perGpuHour": g["index"],
                "rentableNow": g.get("available"), "updatedAt": idx["updatedAt"]}

    def history(self, gpu: str, range: str = "7d") -> dict:
        """Index history of one GPU as [ms, usd] points. range: 24h, 7d, 30d or 90d."""
        return self._req("/v1/history/" + _q(gpu, safe=""), params={"range": range})

    def providers(self) -> dict:
        """The live price of every GPU on every marketplace."""
        return self._req("/v1/providers")

    def baskets(self) -> dict:
        """Basket indices (Compute, Datacenter, Consumer), base 100."""
        return self._req("/v1/baskets")

    def report(self, to: Optional[str] = None, days: Optional[int] = None) -> dict:
        """Market report. Ends at 00:00 UTC of `to` ("2026-12-06", default today) and covers `days` (default 7)."""
        return self._req("/v1/report", params={"to": to, "days": days})

    def settlement(self, gpu: str, at: str, window: str = "run") -> dict:
        """Settlement price at a past moment ("2026-12-05T12:00Z", read as UTC), with the on-chain proof.

        window: "run" (the last run at or before the time), "1h" or "24h" (the mean over the window ending there).
        """
        return self._req("/v1/settlement", params={"gpu": gpu, "at": at, "window": window})

    def fit(self, model: str, quant: str = "fp16") -> dict:
        """Cheapest GPU setups that can serve a model, e.g. fit("llama-3.1-70b", "int4")."""
        return self._req("/v1/fit", params={"model": model, "quant": quant})

    def tokens(self) -> dict:
        """Price of 1M output tokens per GPU, from MLPerf throughput."""
        return self._req("/v1/tokens")

    def oracle(self) -> dict:
        """The on-chain oracle: address, last pushed prices."""
        return self._req("/v1/oracle")

    def status(self) -> dict:
        """Health of the index, sources and oracle."""
        return self._req("/v1/status")

    def ask(self, question: str) -> dict:
        """Ask FLOPX AI what to rent. Daily limits apply (more with an API key)."""
        return self._req("/v1/ask", method="POST", body={"question": question})
