# CoinGecko listing form: FLOPX (XFLOP)

Answers for each field, in the order the form asks for them. Check the [CHECK] items before submitting.

## 1. Basic coin/token information

| Field | Answer |
|---|---|
| Listing type | Active Listing |
| Coin/Token Name | FLOPX |
| Coin/Token Symbol | XFLOP |
| Website URL | https://flopx.xyz |
| Website URL (2) | https://flopx.xyz/docs |
| Website URL (3) | https://github.com/flopx-xyz/flopx |
| Whitepaper Link | https://flopx.xyz/docs (method, data sources and API; there is no separate whitepaper) |
| Submitter's Role | Founder / Developer [CHECK: your role] |
| Submitter's Telegram | [CHECK: your username] |

## 2. Project information

### What is the project about? (required)

FLOPX is an open price index for GPU compute. Every five minutes it collects public on-demand rental prices for GPUs such as the B200, H200, H100, A100, L40S and RTX 4090 from open GPU marketplaces (currently Akash Network, Lium and Nosana), takes the median price of each provider and then the median across providers, and publishes one fair price per GPU-hour. The index, its history, OHLC candles, live availability and a model-to-GPU sizing tool are available through a free public API with no key, an MCP server for AI agents and an embeddable widget. XFLOP is the project's token on Robinhood Chain.

### What makes your project unique?

FLOPX publishes a single reference price per GPU model instead of a list of offers. The method is deterministic and documented: per-provider medians with outlier filtering, then a median across providers, so a marketplace with thousands of listings cannot outweigh a smaller one. Only sources whose terms allow use in an index are included. The full code is open source under the MIT licence, so anyone can recompute the index. The data is built for software: an OpenAPI 3.1 spec, llms.txt for language models, an MCP server for AI agents, and an on-chain oracle contract for Robinhood Chain.

### History of your project?

FLOPX went live on 1 December 2026 with a public index for 19 GPU models built from Akash Network and Lium. In its first days the project shipped six public releases, each logged in its changelog: a markets view with candlestick charts and provider depth, live availability (how many GPUs are rentable right now), the XFLOP token launch on Robinhood Chain through the Pons launchpad, and version 0.6 with a model-to-GPU sizing tool, an MCP server, an embeddable widget, Nosana as a third data source and the FlopxOracle contract. HEY Research lists FLOPX as a verified builder.

### What's next for your project?

The published roadmap has four phases. Phase 02 brings the index on-chain: deploying the FlopxOracle contract on Robinhood Chain so smart contracts can read a GPU-hour price, a typed SDK, a public status page and wallet-based access for XFLOP holders. Phase 03 adds signals: a daily index post, price and availability alerts through webhooks and Telegram, more data sources added with the providers' permission, and per-region views. Phase 04 researches basket indices such as an H100 or datacenter index, historical data exports and using the index as a settlement reference for compute deals.

### What can your coin/token be used for?

XFLOP is the token of the FLOPX project on Robinhood Chain. The index data itself stays free for everyone. The roadmap ties the token to access features as they ship: holders signing in with their wallet will get higher API limits for apps and agents, early price and availability alerts before they reach the public feed, and a vote on which GPUs and data sources are added next. XFLOP is not a share in the project and does not pay revenue. Each access feature is listed on the public roadmap and marked as shipped only once it is live and can be checked on the site.

## 3. Exchange trading information

| Field | Answer |
|---|---|
| Exchange Name | Uniswap V4 (Robinhood Chain) [CHECK: pick it from the list; if Robinhood Chain is not in the list, CoinGecko cannot list it yet] |
| Exchange Trade URL | [CHECK] Uniswap analytics page of the pool. Pool id: 0xe03e5d6616b7533662d3337654664229bb3e50b598c0ef116dc40dbace8945da. Backup: https://dexscreener.com/robinhood/0xe03e5d6616b7533662d3337654664229bb3e50b598c0ef116dc40dbace8945da |

## 4. Block explorer links

| Field | Answer |
|---|---|
| Explorer Link | https://robinhoodchain.blockscout.com/token/0x82b9519671c05e39f12b67197a6a4f14ead3116d |

## 5. Asset type and details

| Field | Answer |
|---|---|
| Coin or Token | Token |
| Blockchain Platform (1) | Robinhood Chain |
| Contract Address (1) | 0x82b9519671c05e39f12b67197a6a4f14ead3116d |
| Contract Decimal Places (1) | 18 |

## 6. Coin holders and distribution schedule

| Field | Answer |
|---|---|
| Top Holder List Url | https://robinhoodchain.blockscout.com/token/0x82b9519671c05e39f12b67197a6a4f14ead3116d?tab=holders |
| Distribution Schedule | https://flopx.xyz/token#supply |

## 7. Coin/token supply information

| Field | Answer |
|---|---|
| TGE (Token Generation Event) | 2026-12-02 |
| Max Supply Amount | 1000000000 |
| Is Infinite Supply | No (leave unchecked). The contract has no mint function and no owner. |

## 8. Total supply

| Field | Answer |
|---|---|
| Total Supply Amount | 979459768.11 |
| Total Supply API | https://flopx.xyz/v1/token/supply/total |
| Burned Wallet | 0x000000000000000000000000000000000000dEaD |

## 9. Circulating supply

| Field | Answer |
|---|---|
| Circulating Supply Amount | 979459768.11 |
| Circulating Supply API | https://flopx.xyz/v1/token/supply/circulating |
| Vested/Locked Wallet | At submission: empty. Since 2026-12-03 the team holds 5,492,425.12 XFLOP at 0xc24ed03cd53684c18075191514e740b64a8d5aff (fomo team tag); excluded from circulating in the API. Send CoinGecko an update with this wallet. |

The two APIs return a plain number, read live from the contract: totalSupply() minus the balance of 0x…dEaD, cached for 5 minutes.

## 10. Initial token allocation [CHECK: confirm how the Pons launch allocated the supply]

| Allocation Name | Percentage | TGE % | Cliff | Vesting | Release Schedule |
|---|---|---|---|---|---|
| Public launch (Pons launchpad, Uniswap v4 pool) | 100 | 100 | 0 | 0 | Fully unlocked at TGE on 2026-12-02. No presale, team or vesting allocation. |

## 11. Additional supply information

XFLOP has a fixed maximum supply of 1,000,000,000 tokens, all minted at launch on 2 December 2026 through the Pons launchpad on Robinhood Chain. The contract has no mint function and no owner, so the supply cannot increase. Tokens can only be removed by burning: 20,540,231.89 XFLOP are held at the dead address 0x000000000000000000000000000000000000dEaD and are excluded from total and circulating supply. There is no vesting or lock-up schedule. Live figures: https://flopx.xyz/v1/token/supply

## Step 3: Additional information

| Field | Answer |
|---|---|
| X | https://x.com/flopx_xyz |
| GitHub | https://github.com/flopx-xyz/flopx |
| Docs / API | https://flopx.xyz/docs · https://flopx.xyz/openapi.json |
| Logo | brand/avatar.png (or web/logo.svg) |

## 12–16. Community, categories, remarks (form part 2)

| Field | Answer |
|---|---|
| X Profile Link | https://x.com/flopx_xyz |
| Other social links | leave empty |
| GitHub | https://github.com/flopx-xyz/flopx |
| Token Image | brand/avatar.png |
| Review | Standard 5-day (Regular Pass, free) |

### Category 1: Robinhood Chain Ecosystem
XFLOP is a token deployed natively on Robinhood Chain (chain id 4663), contract 0x82b9519671c05e39f12b67197a6a4f14ead3116d (https://robinhoodchain.blockscout.com/token/0x82b9519671c05e39f12b67197a6a4f14ead3116d). It was launched on 2 December 2026 through the Pons launchpad and trades in a Uniswap v4 XFLOP/ETH pool on Robinhood Chain. The project's on-chain roadmap (the FlopxOracle contract) also targets Robinhood Chain. Details: https://flopx.xyz/token and https://flopx.xyz/docs

### Category 2: Artificial Intelligence (AI)
FLOPX is a price index for the GPUs used to train and run AI models (B200, H200, H100, A100, L40S, RTX 4090 and more). It publishes one fair price per GPU-hour every five minutes from open GPU marketplaces (Akash Network, Lium, Nosana). It also offers a model-to-GPU sizing tool (https://flopx.xyz/fit) that shows which GPUs can run a given AI model and at what cost, and an MCP server so AI agents can query GPU prices directly. Source: https://github.com/flopx-xyz/flopx

### Category 3: Analytics
FLOPX is a data and analytics product: it collects public GPU rental prices, filters outliers, computes per-provider medians and a median across providers, and publishes the resulting index with history, OHLC candles, live availability and provider depth through a free public API (OpenAPI 3.1 spec at https://flopx.xyz/openapi.json, docs at https://flopx.xyz/docs). The method is documented and the full code is open source under the MIT licence, so anyone can recompute the index.

### Remarks
FLOPX is an open GPU-hour price index (https://flopx.xyz) live since 1 December 2026, with the full source code public on GitHub. XFLOP has a fixed supply of 1,000,000,000 (no mint function, no owner); burned tokens sit at the dead address and are excluded from total and circulating supply. Live supply endpoints: https://flopx.xyz/v1/token/supply/total and https://flopx.xyz/v1/token/supply/circulating. The token contract is linked from our website and docs (https://flopx.xyz/docs#contracts). We will publish the verification post on X (@flopx_xyz) after submitting.
