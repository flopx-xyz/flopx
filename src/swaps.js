// $XFLOP trades straight from Robinhood Chain: Uniswap v4 Swap events of our pool.
// Synced into D1 by the cron, then aggregated into candles. No third-party rate limits.

export const RPC = "https://rpc.mainnet.chain.robinhood.com";
/** Public RPCs tried in turn: the official one often answers 429 to Cloudflare egress. Pocket serves logs and history without a key. */
export const RPCS = [RPC, "https://robinhood.api.pocket.network"];
export const POOL_MANAGER = "0x8366a39cc670b4001a1121b8f6a443a643e40951";
export const POOL_ID = "0xe03e5d6616b7533662d3337654664229bb3e50b598c0ef116dc40dbace8945da";
// Swap(bytes32 indexed id, address indexed sender, int128 amount0, int128 amount1, uint160 sqrtPriceX96, uint128 liquidity, int24 tick, uint24 fee)
export const SWAP_TOPIC = "0x40e9cecb9f5f1f1c5b9c97dec2917b7ee92e57ba5563708daca94dd84ad7112f";
export const LAUNCH_BLOCK = 0x7a11e05;
const CHUNK = 200_000;
const LOG_CAP = 1000; // max logs the public RPC returns per eth_getLogs
// Subrequests per sync run, retries included. The Worker allows 50 per invocation and the supply read shares it.
// A backlog catches up over several runs (progress is kept in kv 'swaps_cursor').
export const SUB_BUDGET = 30;
const SWAP_TRIES = 3;

/** two's complement int from a 32-byte hex word */
function int256(hex) { const v = BigInt("0x" + hex); return v >= 1n << 255n ? v - (1n << 256n) : v; }

/**
 * Decode one Swap log. currency0 = ETH, currency1 = XFLOP.
 * @returns {{block:number, logIndex:number, priceEth:number, eth:number, side:"buy"|"sell"}}
 */
export function decodeSwap(log) {
  const d = log.data.slice(2);
  const w = (i) => d.slice(i * 64, i * 64 + 64);
  const amount0 = int256(w(0)), amount1 = int256(w(1)), sqrtP = BigInt("0x" + w(2));
  const ratio = (Number(sqrtP) / 2 ** 96) ** 2; // XFLOP per ETH
  return {
    block: parseInt(log.blockNumber, 16),
    logIndex: parseInt(log.logIndex, 16),
    priceEth: 1 / ratio, // ETH per XFLOP
    eth: Math.abs(Number(amount0)) / 1e18,
    side: amount1 > 0n ? "buy" : "sell", // swapper receives XFLOP on a buy
  };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** JSON-RPC call with retry and backoff on 429/5xx; each retry moves to the next public RPC in RPCS. */
export async function rpc(fetchFn, body, tries = 5) {
  for (let i = 0; ; i++) {
    const r = await fetchFn(RPCS[i % RPCS.length], { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (r.ok) return r.json();
    if (i >= tries - 1 || !(r.status === 429 || r.status >= 500)) throw new Error(`rpc HTTP ${r.status}`);
    if (i % RPCS.length === RPCS.length - 1) await sleep(Math.min(4000, 500 * 2 ** i) + Math.random() * 500);
  }
}

/** fetch wrapper that counts calls. */
export function counted(fetchFn) { let n = 0; const f = (u, o) => { n++; return fetchFn(u, o); }; f.used = () => n; return f; }

/**
 * Fetch and decode swaps from block `from` on, with block timestamps, within a subrequest budget.
 * The public RPC returns at most LOG_CAP logs per eth_getLogs, so a full window is split in half and retried.
 * Logs carry blockTimestamp "0x0" on this chain, so timestamps come from eth_getBlockByNumber, one block per call:
 * the public RPC refuses JSON-RPC batches from Cloudflare.
 * Returns swaps only up to the last block whose timestamp was fetched, and `scannedTo`: the last block fully handled.
 * @returns {Promise<{swaps: any[], done: boolean, scannedTo: number}>}
 */
export async function fetchSwaps(fetchFn, from, to, budget = Infinity) {
  const f = counted(fetchFn);
  const canCall = () => budget - f.used() >= SWAP_TRIES;
  const logs = [];
  let a = from, complete = true;
  while (a <= to) {
    let b = Math.min(to, a + CHUNK - 1), res;
    for (;;) {
      if (!canCall()) { complete = false; break; }
      res = await rpc(f, { jsonrpc: "2.0", id: 1, method: "eth_getLogs",
        params: [{ address: POOL_MANAGER, fromBlock: "0x" + a.toString(16), toBlock: "0x" + b.toString(16), topics: [SWAP_TOPIC, POOL_ID] }] }, SWAP_TRIES);
      if (res.error) throw new Error(`getLogs: ${res.error.message}`);
      if (res.result.length < LOG_CAP || b === a) break;
      b = a + Math.floor((b - a) / 2); // capped: narrow the window
    }
    if (!complete) break;
    logs.push(...res.result);
    a = b + 1;
  }
  const swaps = logs.map(decodeSwap);
  /** @type {Record<number, number>} */
  const ts = {};
  const blocks = [...new Set(swaps.map((s) => s.block))].sort((x, y) => x - y);
  for (const n of blocks) {
    if (!canCall()) break;
    const r = await rpc(f, { jsonrpc: "2.0", id: 1, method: "eth_getBlockByNumber", params: ["0x" + n.toString(16), false] }, SWAP_TRIES);
    if (r.result) ts[n] = parseInt(r.result.timestamp, 16) * 1000; else break;
  }
  // Keep a gap-free prefix: stop at the first block without a timestamp.
  const firstMissing = blocks.find((n) => !ts[n]);
  const out = swaps.filter((s) => (firstMissing === undefined || s.block < firstMissing) && ts[s.block]).map((s) => ({ ...s, ts: ts[s.block] }));
  const scannedTo = firstMissing !== undefined ? firstMissing - 1 : a - 1;
  return { swaps: out, done: complete && firstMissing === undefined, scannedTo };
}

const GT_TRADES = "https://api.geckoterminal.com/api/v2/networks/robinhood/pools/" + POOL_ID + "/trades";
/** Offset for log indexes of trades taken from GeckoTerminal (it has no log index); keeps them apart from real ones. */
export const GT_LOG_BASE = 1_000_000;

/**
 * GeckoTerminal trades (last 24h, newest first) -> our swap rows, for blocks after `afterBlock`.
 * Used when the public RPC refuses the Worker (HTTP 429). Price and amount come straight from the trade.
 */
export function parseGtTrades(json, afterBlock) {
  const rows = (json?.data ?? []).map((d) => d.attributes).filter((a) => a && a.block_number > afterBlock && !a.is_anomalous);
  rows.reverse(); // oldest first
  const seen = {};
  return rows.map((a) => {
    const buy = a.kind === "buy";
    const eth = Number(buy ? a.from_token_amount : a.to_token_amount), xflop = Number(buy ? a.to_token_amount : a.from_token_amount);
    const i = (seen[a.block_number] = (seen[a.block_number] ?? -1) + 1);
    return { block: a.block_number, logIndex: GT_LOG_BASE + i, ts: Date.parse(a.block_timestamp), priceEth: eth / xflop, eth, side: buy ? "buy" : "sell" };
  }).filter((s) => s.eth > 0 && Number.isFinite(s.priceEth));
}

/** Cron step: append new swaps to D1. @param {D1Database} db @param {typeof fetch} fetchFn */
export async function syncSwaps(db, fetchFn) {
  const last = await db.prepare("SELECT MAX(block) AS b FROM token_swaps").first();
  const cur = await db.prepare("SELECT v FROM kv WHERE k = 'swaps_cursor'").first().catch(() => null);
  const from = Math.max(last?.b ?? LAUNCH_BLOCK - 1, Number(cur?.v ?? 0)) + 1;
  const f = counted(fetchFn);
  let swaps, scannedTo = null;
  try {
    const head = await rpc(f, { jsonrpc: "2.0", id: 1, method: "eth_blockNumber", params: [] }, SWAP_TRIES);
    const to = parseInt(head.result, 16);
    if (!(to >= from)) return 0;
    ({ swaps, scannedTo } = await fetchSwaps(f, from, to, SUB_BUDGET - f.used()));
  } catch (e) {
    // The public RPC sometimes answers 429 to Cloudflare: fall back to GeckoTerminal's trade feed.
    let r;
    for (let i = 0; i < 2; i++) {
      r = await fetchFn(GT_TRADES, { headers: { accept: "application/json" } });
      if (r.status !== 429) break;
      await sleep(3000);
    }
    if (!r.ok) throw new Error(`rpc: ${String(e.message).slice(0, 80)}; geckoterminal HTTP ${r.status}`);
    swaps = parseGtTrades(await r.json(), from - 1);
  }
  if (swaps.length) await db.batch(swaps.map((s) => db.prepare("INSERT OR IGNORE INTO token_swaps (block, log_index, ts, price_eth, eth, side) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(s.block, s.logIndex, s.ts, s.priceEth, s.eth, s.side)));
  // Remember how far the chain was scanned, so quiet stretches without swaps are not scanned again.
  if (scannedTo != null && scannedTo >= from) await db.prepare("INSERT INTO kv (k, v, ts) VALUES ('swaps_cursor', ?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v, ts = excluded.ts")
    .bind(String(scannedTo), Date.now()).run().catch(() => {});
  return swaps.length;
}

/**
 * Trades -> OHLCV candles in USD. rows: [{ts, price_eth, eth}] time-ordered.
 * @returns {[number, number, number, number, number, number][]} [t, o, h, l, c, volumeUsd]
 */
export function swapCandles(rows, step, ethUsd) {
  const out = [];
  for (const r of rows) {
    const t = Math.floor(r.ts / step) * step, p = r.price_eth * ethUsd, v = r.eth * ethUsd;
    const c = out[out.length - 1];
    if (c && c[0] === t) { c[2] = Math.max(c[2], p); c[3] = Math.min(c[3], p); c[4] = p; c[5] += v; }
    else out.push([t, c ? c[4] : p, Math.max(p, c ? c[4] : p), Math.min(p, c ? c[4] : p), p, v]);
  }
  return out;
}

/**
 * Conservative XFLOP price in ETH for valuing burns: the lower of the last swap price and the median swap price
 * of the past hour. @param {{ts:number, price_eth:number}[]} hour  swaps of the past hour, any order
 * @param {{price_eth:number}|null} last  the latest swap (may be older than an hour) @returns {number|null}
 */
export function burnPriceEth(hour, last) {
  const ps = hour.map((r) => Number(r.price_eth)).filter((x) => x > 0).sort((a, b) => a - b);
  const lastP = Number(last?.price_eth ?? 0);
  if (!(lastP > 0)) return null;
  if (!ps.length) return lastP;
  const m = ps.length >> 1, med = ps.length % 2 ? ps[m] : (ps[m - 1] + ps[m]) / 2;
  return Math.min(lastP, med);
}

// ---- ETH/USD from the chain ----
// The deepest ETH/USDG pool on the same Uniswap v4 PoolManager (fee 0.05%, tick spacing 10, no hooks, created at
// block 169464). Its price is read with PoolManager.extsload(slot0), one eth_call, so the USD value of anything
// priced in ETH needs no third-party price API.
export const ETH_USDG_POOL = "0x387bf619da4d3fb62bb276482693dba1b9b3520f573cabdfe033384a24125982";
/** keccak256(abi.encode(ETH_USDG_POOL, 6)): where PoolManager keeps that pool's slot0 (pools mapping is at slot 6). */
export const ETH_USDG_SLOT0 = "0x2ccd5fae847f77763aec335b87309dfb6f6f067afc3735ee3d1967cc5e781729";
const EXTSLOAD = "0x1e2eaeaf"; // extsload(bytes32)

/** slot0 word -> USD per ETH. sqrtPriceX96 is the low 160 bits; currency0 = ETH (18 decimals), currency1 = USDG (6). */
export function ethUsdFromSlot0(word) {
  const sqrtP = BigInt(word) & ((1n << 160n) - 1n);
  if (sqrtP === 0n) return null;
  const usd = (Number(sqrtP) / 2 ** 96) ** 2 * 1e12;
  return usd > 100 && usd < 100_000 ? Math.round(usd * 100) / 100 : null; // outside this band the pool is broken, not ETH
}

/** USD per ETH from the ETH/USDG pool, or null. @param {typeof fetch} fetchFn */
export async function ethUsdOnChain(fetchFn) {
  try {
    const r = await rpc(fetchFn, { jsonrpc: "2.0", id: 1, method: "eth_call", params: [{ to: POOL_MANAGER, data: EXTSLOAD + ETH_USDG_SLOT0.slice(2) }, "latest"] }, 4);
    return r?.result && r.result.length === 66 ? ethUsdFromSlot0(r.result) : null;
  } catch { return null; }
}
