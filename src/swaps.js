// $XFLOP trades straight from Robinhood Chain: Uniswap v4 Swap events of our pool.
// Synced into D1 by the cron, then aggregated into candles. No third-party rate limits.

export const RPC = "https://rpc.mainnet.chain.robinhood.com";
export const POOL_MANAGER = "0x8366a39cc670b4001a1121b8f6a443a643e40951";
export const POOL_ID = "0xe03e5d6616b7533662d3337654664229bb3e50b598c0ef116dc40dbace8945da";
// Swap(bytes32 indexed id, address indexed sender, int128 amount0, int128 amount1, uint160 sqrtPriceX96, uint128 liquidity, int24 tick, uint24 fee)
export const SWAP_TOPIC = "0x40e9cecb9f5f1f1c5b9c97dec2917b7ee92e57ba5563708daca94dd84ad7112f";
export const LAUNCH_BLOCK = 0x7a11e05;
const CHUNK = 200_000;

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
/** JSON-RPC call with retry and backoff on 429/5xx (the public RPC is rate-limited). */
async function rpc(fetchFn, body, tries = 5) {
  for (let i = 0; ; i++) {
    const r = await fetchFn(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (r.ok) return r.json();
    if (i >= tries - 1 || !(r.status === 429 || r.status >= 500)) throw new Error(`rpc HTTP ${r.status}`);
    await sleep(500 * 2 ** i);
  }
}

/** Fetch and decode swaps in [from, to], with block timestamps. */
export async function fetchSwaps(fetchFn, from, to) {
  const logs = [];
  for (let a = from; a <= to; a += CHUNK) {
    const b = Math.min(to, a + CHUNK - 1);
    const res = await rpc(fetchFn, { jsonrpc: "2.0", id: 1, method: "eth_getLogs",
      params: [{ address: POOL_MANAGER, fromBlock: "0x" + a.toString(16), toBlock: "0x" + b.toString(16), topics: [SWAP_TOPIC, POOL_ID] }] });
    if (res.error) throw new Error(`getLogs: ${res.error.message}`);
    logs.push(...res.result);
  }
  const swaps = logs.map(decodeSwap);
  const blocks = [...new Set(swaps.map((s) => s.block))];
  const ts = {};
  for (let i = 0; i < blocks.length; i += 20) {
    if (i) await sleep(250);
    const batch = blocks.slice(i, i + 20).map((n, k) => ({ jsonrpc: "2.0", id: k, method: "eth_getBlockByNumber", params: ["0x" + n.toString(16), false] }));
    const res = await rpc(fetchFn, batch);
    for (const r of Array.isArray(res) ? res : [res]) if (r.result) ts[parseInt(r.result.number, 16)] = parseInt(r.result.timestamp, 16) * 1000;
  }
  return swaps.filter((s) => ts[s.block]).map((s) => ({ ...s, ts: ts[s.block] }));
}

/** Cron step: append new swaps to D1. @param {D1Database} db @param {typeof fetch} fetchFn */
export async function syncSwaps(db, fetchFn) {
  const last = await db.prepare("SELECT MAX(block) AS b FROM token_swaps").first();
  const from = (last?.b ?? LAUNCH_BLOCK - 1) + 1;
  const head = await rpc(fetchFn, { jsonrpc: "2.0", id: 1, method: "eth_blockNumber", params: [] });
  const to = parseInt(head.result, 16);
  if (!(to >= from)) return 0;
  const swaps = await fetchSwaps(fetchFn, from, to);
  if (!swaps.length) return 0;
  await db.batch(swaps.map((s) => db.prepare("INSERT OR IGNORE INTO token_swaps (block, log_index, ts, price_eth, eth, side) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(s.block, s.logIndex, s.ts, s.priceEth, s.eth, s.side)));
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
