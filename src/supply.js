// $XFLOP supply, read live from the token contract on Robinhood Chain.
// The contract has no mint function and no owner: supply is fixed at 1,000,000,000 and can only go down by burns.
import { rpc } from "./swaps.js";
import { XFLOP } from "./token.js";

export const DEAD = "0x000000000000000000000000000000000000dEaD";
/** Team wallets (and any locked wallets): their tokens do not count as circulating. */
export const LOCKED = ["0xc24ed03cd53684c18075191514e740b64a8d5aff"]; // team fomo account (holds XFLOP for the fomo team tag), added 2026-12-03

const pad = (a) => a.toLowerCase().replace(/^0x/, "").padStart(64, "0");

let last = null, lastAt = 0;
/** Live supply, cached 5 minutes per isolate; on RPC failure the last good value is served. @param {typeof fetch} fetchFn */
export async function readSupply(fetchFn) {
  if (last && Date.now() - lastAt < 300_000) return last;
  try { last = await readSupplyLive(fetchFn); lastAt = Date.now(); return last; }
  catch (e) { if (last) return last; throw e; }
}

/** @param {typeof fetch} fetchFn */
export async function readSupplyLive(fetchFn) {
  const calls = [{ data: "0x18160ddd" }, { data: "0x70a08231" + pad(DEAD) }, ...LOCKED.map((a) => ({ data: "0x70a08231" + pad(a) }))];
  // one call at a time: the public RPC rate-limits JSON-RPC batches from Cloudflare
  const v = [];
  for (const c of calls) {
    const r = await rpc(fetchFn, { jsonrpc: "2.0", id: 1, method: "eth_call", params: [{ to: XFLOP.token, data: c.data }, "latest"] });
    if (!r.result) throw new Error("eth_call failed");
    v.push(BigInt(r.result));
  }
  const minted = v[0], burned = v[1], locked = v.slice(2).reduce((a, b) => a + b, 0n);
  const units = (x) => Number(x / 10n ** 12n) / 1e6; // 18 decimals -> token units, 6 decimals kept
  return { minted: units(minted), burned: units(burned), total: units(minted - burned), circulating: units(minted - burned - locked) };
}

/** Supply for the API: live (cached), stored to D1; if the RPC fails, the last stored value. @param {D1Database} db @param {typeof fetch} fetchFn */
export async function supplyFor(db, fetchFn) {
  try {
    const s = await readSupply(fetchFn);
    await saveSupply(db, s).catch(() => {});
    return { ...s, asOf: Date.now() };
  } catch (e) {
    const row = await db.prepare("SELECT v, ts FROM kv WHERE k = 'supply'").first();
    if (!row) throw e;
    return { ...JSON.parse(String(row.v)), asOf: Number(row.ts) };
  }
}

/** @param {D1Database} db */
export async function saveSupply(db, s) {
  await db.prepare("INSERT INTO kv (k, v, ts) VALUES ('supply', ?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v, ts = excluded.ts").bind(JSON.stringify(s), Date.now()).run();
}
