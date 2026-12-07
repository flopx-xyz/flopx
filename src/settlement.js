// Settlement price: the index of one GPU at a past moment, or its average over a window ending there,
// together with what is needed to check it against Robinhood Chain (see proof.js): the hash of every raw run
// it is built from and the oracle transactions whose input carries the root over those hashes.
// Two sides of a contract can agree on "FLOPX H100_SXM, 1h, 2026-12-05 12:00 UTC" before the fact and both
// get the same number after it.

import { GPU_BY_ID } from "./gpus.js";

const MIN = 60_000, HOUR = 3_600_000;
/** One run every 5 minutes. */
export const STEP = 5 * MIN;
/** window=run takes the last run at or before the time; it has to be this close. */
export const MAX_GAP = 15 * MIN;
export const WINDOWS = { run: 0, "1h": HOUR, "24h": 24 * HOUR };
const EXPLORER = "https://robinhoodchain.blockscout.com/tx/";
const r4 = (x) => Math.round(x * 1e4) / 1e4;
const iso = (t) => new Date(t).toISOString();

/**
 * The moment asked for, in unix ms, or null. Takes "2026-12-05T12:00Z", "2026-12-05T12:00" and "2026-12-05"
 * (always read as UTC), or unix ms. The future has no settlement price.
 */
export function settlementTime(at, now = Date.now()) {
  const s = String(at ?? "").trim();
  let t = NaN;
  if (/^\d{12,14}$/.test(s)) t = Number(s);
  else if (/^\d{4}-\d{2}-\d{2}$/.test(s)) t = Date.parse(s + "T00:00:00Z");
  else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?$/.test(s)) t = Date.parse(/(Z|[+-]\d{2}:\d{2})$/.test(s) ? s : s + "Z");
  return Number.isFinite(t) && t > 0 && t <= now ? t : null;
}

/**
 * @param {{ts:number, idx:number, held?:string|null}[]} points  runs of the GPU in (at - span, at], in time order;
 *   held = JSON {provider: unix ms of its last run with data} when the index of that run includes a held price (method v4)
 * @param {{ts:number, hash:string}[]} raws   raw runs in the same range
 * @param {{root:string, from_ts:number, to_ts:number, runs:number, tx:string}[]} anchors  anchors that overlap the range, in time order
 * @param {{gpu:string, at:number, window:string}} o
 * @returns {object|null} null when there is no run to settle on
 */
export function buildSettlement(points, raws, anchors, o) {
  const span = WINDOWS[o.window];
  const used = span ? points : points.slice(-1);
  if (!used.length) return null;
  const hash = new Map(raws.map((r) => [Number(r.ts), r.hash]));
  const list = anchors.map((a) => ({ root: a.root, tx: a.tx, from: Number(a.from_ts), to: Number(a.to_ts), runs: Number(a.runs), explorer: EXPLORER + a.tx }));
  const runs = used.map((p) => {
    const ts = Number(p.ts), i = list.findIndex((a) => a.from <= ts && ts <= a.to);
    return [ts, r4(p.idx), hash.get(ts) ?? null, i < 0 ? null : i];
  });
  const cited = [...new Set(runs.map((r) => r[3]).filter((i) => i != null))];
  for (const r of runs) if (r[3] != null) r[3] = cited.indexOf(r[3]);
  const anchored = runs.filter((r) => r[2] && r[3] != null).length;
  const lastAnchor = list.length ? list[list.length - 1].to : 0;
  // Runs after the newest anchor wait for the next oracle push (within the hour).
  const pending = runs.filter((r) => r[2] && r[3] == null && r[0] > lastAnchor).length;
  const vals = runs.map((r) => r[1]), expected = span ? Math.round(span / STEP) : 1;
  // Method v4: runs whose index includes a price held from an earlier run, and which marketplaces those were.
  const heldBy = new Set();
  let heldRuns = 0;
  for (const p of used) {
    let h = null;
    try { h = p.held ? JSON.parse(String(p.held)) : null; } catch {}
    if (h && Object.keys(h).length) { heldRuns++; for (const k of Object.keys(h)) heldBy.add(k); }
  }
  return {
    gpu: o.gpu, label: GPU_BY_ID[o.gpu]?.label ?? o.gpu, at: iso(o.at), window: o.window, unit: "USD per GPU-hour",
    // The mean of the published (4-decimal) run values, so anyone adding them up gets the same number.
    price: r4(vals.reduce((s, v) => s + v, 0) / vals.length),
    rule: span ? `mean of the index over every run in the ${o.window} ending at this time` : "the index of the last run at or before this time",
    low: Math.min(...vals), high: Math.max(...vals),
    runs: runs.length, expected, complete: runs.length >= expected * 0.9,
    from: iso(runs[0][0]), to: iso(runs[runs.length - 1][0]),
    // How much of this price rests on a marketplace that had no listing at the time (its last price is kept for up to 24 hours).
    held: { runs: heldRuns, share: Math.round((heldRuns / runs.length) * 100), providers: [...heldBy].sort() },
    proof: {
      status: anchored === runs.length ? "anchored" : pending && anchored + pending === runs.length ? "pending" : anchored ? "partly" : "none",
      anchoredRuns: anchored, pendingRuns: pending,
      anchors: cited.map((i) => list[i]),
      // [run time in unix ms, index, sha256 of the raw run, position in anchors]
      runs,
    },
    verify: [
      "Each run: GET /v1/raw/{ts} and check that its SHA-256 is the hash given here.",
      "Each anchor: read the transaction on Robinhood Chain; the last 53 bytes of its input are FLPX, 01, the root, from and to. GET /v1/anchors/{root} lists the runs; sha256 of the lines ts:hash joined by a newline is the root.",
      "Recompute the index of each run from the raw offers with the open code (src/proof.js recompute) and average.",
      "All three steps in one command: node scripts/verify-settlement.mjs " + [o.gpu, iso(o.at), o.window].join(" "),
    ],
    note: "A reference number built from public offers on open marketplaces, not an offer to rent or trade. Raw runs are kept 90 days; runs before 4 December 2026 have no on-chain root. Not financial advice.",
  };
}

/** Reads the runs around `at` from D1 and builds the settlement price. */
export async function settlement(db, gpu, at, window) {
  const from = at - (WINDOWS[window] || MAX_GAP);
  const { results: points } = await db.prepare("SELECT ts, idx, held FROM points WHERE gpu = ?1 AND ts > ?2 AND ts <= ?3 ORDER BY ts").bind(gpu, from, at).all();
  if (!points?.length) return null;
  const a = Number(WINDOWS[window] ? points[0].ts : points[points.length - 1].ts), b = Number(points[points.length - 1].ts);
  const [raws, anchors] = await db.batch([
    db.prepare("SELECT ts, hash FROM raw_runs WHERE ts >= ?1 AND ts <= ?2").bind(a, b),
    db.prepare("SELECT root, from_ts, to_ts, runs, tx FROM anchors WHERE to_ts >= ?1 AND from_ts <= ?2 ORDER BY from_ts").bind(a, b),
  ]);
  return buildSettlement(points, raws.results ?? [], anchors.results ?? [], { gpu, at, window });
}
