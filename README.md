<p align="center"><img src="brand/banner.png" alt="FLOPX: the price of compute" width="100%"></p>

# FLOPX

**The price of compute.** FLOPX is an open price index for GPU compute: one price per GPU-hour, built from open GPU marketplaces, refreshed every 5 minutes, and served free to apps, smart contracts and AI agents.

- **Site:** [flopx.xyz](https://flopx.xyz) · [Markets](https://flopx.xyz/markets) · [Docs](https://flopx.xyz/docs) · [Roadmap](https://flopx.xyz/roadmap) · [Changelog](https://flopx.xyz/changelog)
- **For agents:** [llms.txt](https://flopx.xyz/llms.txt) · [OpenAPI 3.1](https://flopx.xyz/openapi.json)
- **X:** [@flopx_xyz](https://x.com/flopx_xyz)
- **Token contract:** $XFLOP on Robinhood Chain, [`0x82b9519671c05e39f12b67197a6a4f14ead3116d`](https://robinhoodchain.blockscout.com/token/0x82b9519671c05e39f12b67197a6a4f14ead3116d) (Blockscout)
- **Source and releases:** [github.com/flopx-xyz/flopx](https://github.com/flopx-xyz/flopx) · [Releases](https://github.com/flopx-xyz/flopx/releases)

[![FLOPX on HEY Research](https://heyresearch.xyz/api/badge/flopx)](https://heyresearch.xyz/project/flopx)

## Quick start

No key, no sign-up, CORS open:

```bash
curl -s https://flopx.xyz/v1/index | jq '.gpus[] | {gpu, index, available, offers}'
```

## How it works

```
cron, every 5 min
  ├─ adapters (Akash, Lium, Nosana, Spheron) ──▶ normalize GPU names ──▶ index v1 ──▶ D1 (points)
  └─ Robinhood Chain RPC ──▶ $XFLOP Uniswap v4 Swap events ──▶ D1 (token_swaps)

Cloudflare Worker ──▶ /v1/* JSON API + static site (web/)
```

### Verify it yourself

Every run's raw offers are published and hashed, and every oracle transaction on Robinhood Chain carries a root over those hashes. `node scripts/verify.mjs [tx]` reads the root from the chain, checks every hash and recomputes the on-chain prices from the raw offers. Details: https://flopx.xyz/verify

### Index method (v2)

1. **One unit.** Every offer becomes USD per single GPU per hour, on-demand. Spot and MIG slices are excluded.
2. **Normalize.** "H100 80GB HBM3", "h100 SXM5" and "H100 SXM" map to one catalog id (`src/gpus.js`).
3. **Clean.** Per GPU and provider, offers below 0.25× or above 4× of that provider's median are dropped.
4. **Smoothed over one hour (v2).** A provider's price is the median of its run medians over the last hour, so a listing that blinks out for one run does not move the index. A provider with no data for an hour drops out.
5. **One vote per provider.** The index is the median of provider prices, so a marketplace with many listings cannot outvote a cloud with one price.
6. **Verifiable.** Every value ships with the provider prices behind it (`byProvider`, smoothed) and this run's medians (`rawByProvider`). This repository is the code that runs at flopx.xyz.

Alongside the price, each GPU reports **availability**: how many units are rentable right now (`available`) out of how many are listed (`offers`).

## API

| Route | Returns |
| --- | --- |
| `GET /v1/index` | latest index per GPU: price, range, providers, offers, available, per-provider medians, 24h change |
| `GET /v1/history/{gpu}?range=24h\|7d\|30d\|90d` | `[timestamp_ms, price]` points |
| `GET /v1/candles/{gpu}?interval=5m\|1h\|4h\|1d` | OHLC candles from index history |
| `GET /v1/gpus` | GPU catalog |
| `GET /v1/token/stats` | $XFLOP pair stats (DexScreener) |
| `GET /v1/token/ohlcv?tf=5m\|15m\|1h\|4h\|1d` | $XFLOP candles built from on-chain swaps |
| `GET /health` | `{ "ok": true }` |

## Data sources

Only sources whose terms allow use in an index.

| Source | Status | Notes |
| --- | --- | --- |
| Akash Network | enabled | public Console API, prices from on-chain provider bids |
| Lium | enabled | public nodes feed, built for aggregators and agents; we poll once per 5 minutes |
| Nosana | enabled | public market list behind the open explorer; prices are on-chain market parameters on Solana |
| Spheron | enabled | public GPU offers endpoint (unauthenticated per their OpenAPI spec); dedicated offers only, per-GPU price |
| Vast.ai, RunPod | disabled | adapters in `src/adapters/pending/`, enabled only with written permission |

## Repository

| Path | What |
| --- | --- |
| `src/` | Worker: collectors, index method, API, $XFLOP swap sync |
| `src/adapters/` | one file per provider, each with a pure `parse()` |
| `web/` | the site (plain HTML/CSS/JS, no build step) |
| `migrations/`, `schema.sql` | D1 schema |
| `test/` | tests with real provider fixtures |
| `scripts/` | `collect-once.js` (live collection from the CLI), `serve.js` (local preview) |
| `video/` | Remotion project for the launch video |
| `brand/` | logo, banner and post card templates |

## Run it yourself

Needs Node.js 20+ and a Cloudflare account.

```bash
npm install
npm test                                  # 20 tests
node scripts/collect-once.js              # one live collection, printed as a table
npx wrangler d1 create flopx              # put the id into wrangler.toml
npx wrangler d1 execute flopx --remote --file=schema.sql
for f in migrations/*.sql; do npx wrangler d1 execute flopx --remote --file=$f; done
npx wrangler deploy
```

## License

MIT. Prices are public on-demand marketplace prices and may differ from what you pay. Nothing here is financial advice. FLOPX is an independent project, not affiliated with Robinhood Markets, Inc. or any GPU provider.
