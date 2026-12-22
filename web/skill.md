---
name: flopx
description: Live GPU rental prices from the FLOPX index (flopx.xyz), and list prices of cloud quantum computers. Use when the user asks what a GPU costs to rent, what a quantum experiment costs, which GPU or setup to rent for a model, whether a quoted GPU price is fair, where a GPU is cheapest, what a training or inference job will cost, whether GPU prices are rising or falling, or wants an alert on a GPU price or availability. No API key needed.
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
`GET /v1/check?gpu=H100_SXM&price=3.10` → `cheaperThanPct` and `dearerThanPct` say where the quote sits among the
GPUs listed right now (counted in GPUs, not in listings), `vsIndexPct` compares it with the index, `cheapest` and
`dearest` are the ends of the range. Add `&count=8` when the user needs several: `fill.avgPrice` is the average of
the cheapest 8 listed. A listed GPU may already be rented; say so once. A quote above `dearest` is expensive unless it
includes something extra (storage, support, a reserved term). Below `cheapest`: check it is the same GPU and on-demand.
Human page: `https://flopx.xyz/check?gpu=H100_SXM&price=3.10`.

**Where to rent it now**

`GET /v1/route?gpu=H100_SXM&count=8&max=4` → `take` lists the free GPUs to take, cheapest first. `skipped` lists cheaper
listings that are not reported free. If `enough` is false, say how many of the GPUs can be had (`filled`). Free counts are up to
about 5 minutes old, so confirm on the marketplace before paying.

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

### Quantum computers: "What will my experiment cost?"
FLOPX also keeps the list prices of cloud quantum computers (AWS Braket, IBM Quantum, Azure Quantum). These are price
lists, not a market, and not part of the GPU index. `GET /v1/quantum` → `systems[]` with `perTask`, `perShot`,
`perHour` and a `source` link per row. `maxShots` and `minShots` are the most and the fewest shots AWS takes in one on-demand task: a larger run is
several tasks, each with its fee, and every answer below already prices it so. Say how many tasks it takes when `tasks` or `sentAs` is there.
- A budget: `GET /v1/quantum/budget?usd=100` → shots that budget buys on each machine.
- The same machine in two clouds: `GET /v1/quantum/clouds?shots=1000&gates_1q=40&gates_2q=20`.
- A shot with no gate error: `GET /v1/quantum/clean?shots=1000&gates_1q=40&gates_2q=200` → `perCleanShot`,
  `cleanShare`, and `halfDepth2q` (two-qubit gates at which half the shots are lost).
- Shots to buy: `GET /v1/quantum/need?clean_shots=1000&gates_1q=40&gates_2q=200` → `shots` and `cost` per machine.
- A circuit as text: `POST /v1/quantum/circuit?shots=1000` with the OpenQASM 2 or 3 text as the body (or `GET ?qasm=<text>` for a short one) → `circuit` (`qubits`, `gates1q`, `gates2q`) and the same `rows` as `clean`, only for machines it fits on. Counted as written, not compiled to a machine: say so, and name anything in `circuit.unknown`, which was not counted.
- A whole machine by the hour: `GET /v1/quantum/hours?hours=24` → `cost` on each machine sold by the hour, `h100s` (H100 GPUs the same money rents for the same hours) and `h100Hours`. Price only: the two do different work, so never call one a substitute for the other. `hourKind: "runtime"` is billed only while jobs run.
- Book or pay per shot: `GET /v1/quantum/reserve?tasks=10&shots=1000` → for each AWS machine the on-demand bill, the reserved hour, `ofHour` (the bill as a share of that hour) and `breakEvenShots`. A reserved hour is cheaper only if the whole run fits in it; we do not know how many shots a machine takes in an hour, so never promise that it does.
- Price history: `GET /v1/quantum/history` → every machine that has been in the AWS Braket price list since 2020 (`devices`), each maker's per-shot price steps (`makers`), and `moved`, the number of prices changed between two lists. AWS only. `listed` and `gone` are days a price list was published, not launch or retirement days: say so.
- Analog machines: a system with `analog: true` in `/v1/quantum` (QuEra Aquila) runs analog programs, not gate circuits. Never offer it for a circuit made of gates; `budget` leaves it out when gates are given.
- Does the circuit fit: add `qubits=<qubits the circuit needs>` to `budget`, `clean` or `need`. Machines with fewer physical qubits leave `rows` and are listed in `tooSmall`. Say which were left out.
The last two are estimates from the gate fidelities each maker states, not measurements: readout errors, idle time and
routing gates are not counted, so real numbers are worse. Always say "estimate" when you quote them, and never rank
machines as better or worse from them. IonQ on Azure Quantum is priced with error mitigation on, as it is by default
there; `&mitigation=0` prices it switched off. Human page: `https://flopx.xyz/quantum` (the numbers a user types live
in its address, so you can hand them a link such as `https://flopx.xyz/quantum?g2=200&clean=1000#need`).

### "Can I trust this number?"
`GET /v1/quality` → per GPU: sources, dropped outliers, share of runs with a single source, big jumps.
Flag a GPU with one source or the `jumpy` flag when you quote it.
To verify from raw data: `https://flopx.xyz/verify` (one script recomputes the on-chain prices).

### On-chain
Oracle on Robinhood Chain (chain id 4663): `0xc2d1cacea37a0bc7f25e3396f69608f52cab50d5` (live price). Hourly record for settling a past hour: `0xe1b8dc2215f5cd7819cb5afa79c305f867ca9ab1` (`fixingAtOrBefore`, `averageFixing`; written once an hour, starts 2026-12-15).
`getPrice(bytes32 id) → (uint64 price, uint32 updatedAt)`, 6 decimals, id = ASCII left-aligned, e.g. `bytes32("H100_SXM")`.
Check `updatedAt` yourself; it updates on a 2% move and at least hourly.

## Paid extras (optional)

Everything above is free. A few extras answer HTTP 402 with an x402 body until paid on Robinhood Chain
(USDG or ETH, or 25% cheaper by burning XFLOP): more AI answers from `POST /v1/ask`, a custom basket
(`/v1/baskets/custom?gpus=A,B,C`), CSV history (`/v1/export?gpu=...`, add `&preview` for a free sample).
`GET /v1/paid` lists prices. Only pay when the user asked for that extra and approved the spend.

## Reference
OpenAPI: `https://flopx.xyz/openapi.json` · plain-text guide: `https://flopx.xyz/llms.txt` · MCP server: `https://flopx.xyz/docs#agents`
