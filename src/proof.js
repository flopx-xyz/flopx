// Verifiable index: every collection run's raw offers are stored as one canonical JSON string with its SHA-256,
// and every oracle push carries, after the push() arguments, a root over the runs since the previous push.
// Solidity ignores calldata past the ABI arguments, so the deployed FlopxOracle needs no change, and the root
// stays on Robinhood Chain in the transaction input for good.
//
//   leaf  = sha256(raw run string, exactly as served by GET /v1/raw/{ts})
//   root  = sha256(lines "ts:leaf" joined by "\n", runs in time order)
//   input = push(ids, prices) calldata ++ "FLPX" ++ 0x01 ++ root (32 bytes) ++ from ts (uint64 ms) ++ to ts (uint64 ms)
//
// Anyone can take an oracle tx, read the root, download the runs, check every hash, recompute the index with the
// open code (computeIndex + smooth) and compare it with the prices the same tx wrote on-chain: scripts/verify.mjs.
import { computeIndex, smooth, SMOOTH_MS, HOLD_MS } from "./indexer.js";

export const RAW_VERSION = 1;
export const MAGIC = "464c505801"; // "FLPX" + version 1
const TAIL_BYTES = 5 + 32 + 8 + 8;
/** How long raw runs are kept. */
export const RAW_RETENTION = 90 * 86_400_000;

/** The canonical raw record of one run: only observations the index can use, in collection order. */
export function rawRecord(at, method, observations) {
  const obs = observations.filter((o) => o.gpu).map((o) => [o.provider, o.gpu, o.price, o.count ?? null, o.available ?? null]);
  return JSON.stringify({ v: RAW_VERSION, ts: at, method, observations: obs });
}

/** Observations back from a raw record string. */
export function parseRaw(s) {
  const r = JSON.parse(s);
  return { ts: r.ts, method: r.method, observations: r.observations.map(([provider, gpu, price, count, available]) => ({
    provider, gpu, price, ...(count != null ? { count } : {}), ...(available != null ? { available } : {}),
  })) };
}

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
/** @param {string} s @returns {Promise<string>} lowercase hex, no 0x */
export const sha256 = async (s) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));

/** @param {Array<{ts:number, hash:string}>} runs  in time order @returns {Promise<string>} */
export const anchorRoot = (runs) => sha256(runs.map((r) => `${r.ts}:${r.hash}`).join("\n"));

const u64 = (n) => BigInt(n).toString(16).padStart(16, "0");

/** Bytes to append to the push() calldata (hex, no 0x). */
export function encodeAnchor(root, from, to) {
  if (!/^[0-9a-f]{64}$/.test(root)) throw new Error("root must be 32 bytes of hex");
  return MAGIC + root + u64(from) + u64(to);
}

/** Read the anchor from a transaction input, or null when it has none. @param {string} input 0x... */
export function decodeAnchor(input) {
  const h = String(input).toLowerCase().replace(/^0x/, "");
  if (h.length < TAIL_BYTES * 2) return null;
  const t = h.slice(-TAIL_BYTES * 2);
  if (!t.startsWith(MAGIC)) return null;
  return { root: t.slice(10, 74), from: Number(BigInt("0x" + t.slice(74, 90))), to: Number(BigInt("0x" + t.slice(90, 106))), calldata: "0x" + h.slice(0, -TAIL_BYTES * 2) };
}

/**
 * How far back before a run its index reaches, by the method the run was made with:
 * the smoothing hour, and from v4 the 24 hours a price can be held on top of it.
 * @param {number} method
 */
export const lookback = (method) => (method >= 4 ? HOLD_MS + SMOOTH_MS : SMOOTH_MS);

/**
 * Recompute the index of one run from raw records, exactly as the collector does, with the method the run names.
 * @param {string} target  raw record of the run
 * @param {string[]} earlier  raw records of the runs before it, back to lookback(method) (any order, extra ones are ignored)
 */
export function recompute(target, earlier = []) {
  const t = parseRaw(target);
  const history = [];
  for (const s of earlier) {
    const r = parseRaw(s);
    if (!(r.ts < t.ts && t.ts - r.ts <= lookback(t.method))) continue;
    for (const row of computeIndex(r.observations)) history.push({ gpu: row.gpu, ts: r.ts, raw: row.byProvider });
  }
  const rows = computeIndex(t.observations);
  return t.method >= 2 ? smooth(rows, history, t.ts, t.method >= 4 ? HOLD_MS : 0) : rows;
}
