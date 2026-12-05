---
name: flopx
description: Live GPU rental prices from the FLOPX index (flopx.xyz). Use when the user asks what a GPU costs to rent, which GPU or setup to rent for a model, whether a quoted GPU price is fair, where a GPU is cheapest, what a training or inference job will cost, whether GPU prices are rising or falling, or wants an alert on a GPU price or availability. No API key needed.
---

# FLOPX: GPU rental prices you can check

FLOPX publishes one fair price per GPU-hour for each GPU model, every 5 minutes, from open GPU marketplaces.
Base URL: `https://flopx.xyz`. All reads are free JSON, no key, CORS open. Prices are USD per GPU-hour.

## Rules for answers

1. Fetch, never recall. GPU prices move every few minutes; do not answer from memory.
2. Say the time. Every response has `updatedAt`; quote it ("as of 10:35 UTC").
3. An index price is not a quote. It is the median across marketplaces. The user may pay more or less; say so once.
4. Check availability before recommending. `available` is how many are rentable right now; `null` means unknown.
5. Use the GPU ids from `/v1/gpus` exactly (`H100_SXM`, `RTX4090`, `B200`, ...).

## Recipes

### "What does an H100 cost?"
`GET /v1/index` → find the GPU in `gpus[]`. Report `index` (the price), `min`–`max` (range across providers),
`available`/`offers` (rentable now / listed), `providers` (how many sources), `change24h`.

### "Where is it cheapest?"
`GET /v1/providers` → `gpus[].byProvider` is each marketplace's own price, `cheapest` names the lowest,
`spread` is dearest over cheapest in percent. A big spread means shopping around pays.

### "What should I rent for model X?"
`GET /v1/models` lists model ids. `GET /v1/fit?model=llama-3.1-70b&quant=int4` (quant: fp16, fp8, int8, int4)
→ `setups[]` sorted by price, each with `count`, `label`, `perHour`, `perMonth`, `rentableNow`.
Recommend the first setup with `rentableNow: true`. `needGb.total` is the memory the model needs.
For a model not in the list: `GET /v1/fit?gb=48` with the memory you estimate.

### "What will my job cost?"
Hours: take `perHour` from `/v1/fit` (or `index` × GPU count) × hours.
Tokens: `GET /v1/tokens` → `models[].cheapest.usdPerMillionTokens`. That is a best case at full load
(MLPerf throughput); real cost is that divided by the share of peak load the user expects.
Human page with the same math: `https://flopx.xyz/calc?model=<id>&quant=<quant>`.

### "Is $3.10/h for an H100 a fair price?"
Compare with `index`, `min` and `max` from `/v1/index`. Within min–max: normal. Above max: expensive unless it
includes something extra (storage, support, a reserved term). Below min: check it is the same GPU and on-demand.

### "Are GPU prices going up or down?"
`GET /v1/baskets` → three basket indices, base 100: `COMPUTE` (whole market), `DATACENTER`, `CONSUMER`.
Report `level` and `change24h`. For one GPU: `GET /v1/history/H100_SXM?range=7d` (24h, 7d, 30d, 90d) → `[ms, usd]` points.

### "Tell me when..."
Alerts need the user's API key (free: they sign in with a wallet at `https://flopx.xyz/account`).
`POST /v1/alerts` with header `x-api-key` and JSON
`{"gpu":"H100_SXM","below":2.5,"webhook":"<url>"}`. One of `below`, `above` (price), `availableAbove`,
`availableBelow` (GPUs rentable now). `gpu` can also be `IDX_COMPUTE`, `IDX_DATACENTER`, `IDX_CONSUMER`.
The webhook can be a Telegram bot URL (`https://api.telegram.org/bot<token>/sendMessage?chat_id=<id>`),
a Discord or Slack webhook (plain message), or any https URL (signed JSON). Never ask the user to paste a
wallet private key; a webhook URL and an API key are all you need.

### "Can I trust this number?"
`GET /v1/quality` → per GPU: sources, dropped outliers, share of runs with a single source, big jumps.
Flag a GPU with one source or the `jumpy` flag when you quote it.
To verify from raw data: `https://flopx.xyz/verify` (one script recomputes the on-chain prices).

### On-chain
Oracle on Robinhood Chain (chain id 4663): `0xc2d1cacea37a0bc7f25e3396f69608f52cab50d5`.
`getPrice(bytes32 id) → (uint64 price, uint32 updatedAt)`, 6 decimals, id = ASCII left-aligned, e.g. `bytes32("H100_SXM")`.
Check `updatedAt` yourself; it updates on a 2% move and at least hourly.

## Paid extras (optional)

Everything above is free. A few extras answer HTTP 402 with an x402 body until paid on Robinhood Chain
(USDG or ETH, or 25% cheaper by burning XFLOP): more AI answers from `POST /v1/ask`, a custom basket
(`/v1/baskets/custom?gpus=A,B,C`), CSV history (`/v1/export?gpu=...`, add `&preview` for a free sample).
`GET /v1/paid` lists prices. Only pay when the user asked for that extra and approved the spend.

## Reference
OpenAPI: `https://flopx.xyz/openapi.json` · plain-text guide: `https://flopx.xyz/llms.txt` · MCP server: `https://flopx.xyz/docs#agents`
