// Does the oracle keep its promise? The contract is updated when a price moves 2% or more and at least once an
// hour. This compares, for every index run, the price the contract held at that moment with the index of that run.
//
// The contract's price after a push is the index of the run that push carried (anchors.to_ts), and it stays until
// the next push. So the whole on-chain history can be rebuilt from two things already stored: the runs of the
// index and the log of pushes. Nothing here is read from the chain; the pushes themselves are on Robinhood Chain
// for anyone to check (see proof.js), and /v1/anchors lists them.

import { DEVIATION, HEARTBEAT } from "./oracle.js";

const STEP = 300_000, DAY = 86_400_000;
export const MAX_DAYS = 7;
const r2 = (x) => Math.round(x * 100) / 100;
const iso = (t) => new Date(t).toISOString();

/**
 * @param {Array<{gpu:string, ts:number, idx:number}>} points  index runs, any order; must reach back to the push before the window
 * @param {Array<{to_ts:number, at:number, tx?:string}>} pushes  oracle pushes, any order: to_ts = the run pushed, at = when it landed
 * @param {Array<{gpu:string, label:string}>} gpus  GPUs to report (the current index), for labels and order
 * @param {number} now
 * @param {number} [days]
 */
export function buildTracking(points, pushes, gpus, now, days = 1) {
  days = Math.max(1, Math.min(MAX_DAYS, Math.floor(days) || 1));
  const from = now - days * DAY, limit = DEVIATION * 100;
  const ps = pushes.map((p) => ({ to: Number(p.to_ts), at: Number(p.at) })).filter((p) => p.at <= now).sort((a, b) => a.at - b.at);
  /** @type {Record<string, Array<{ts:number, idx:number}>>} */ const by = {};
  for (const p of points) (by[p.gpu] ??= []).push({ ts: Number(p.ts), idx: Number(p.idx) });

  const rows = gpus.map((g) => {
    const a = (by[g.gpu] ?? []).sort((x, y) => x.ts - y.ts);
    const at = new Map(a.map((x) => [x.ts, x.idx]));
    let k = -1, samples = 0, within = 0, worst = 0, worstAt = null, over = 0, longest = 0;
    for (const run of a) {
      if (run.ts < from) continue;
      while (k + 1 < ps.length && ps[k + 1].at <= run.ts) k++;
      // The price the contract held when this run was made: the index of the run carried by the last push before it.
      let j = k;
      while (j >= 0 && !at.has(ps[j].to)) j--; // a push that did not carry this GPU leaves its older price in place
      if (j < 0) continue; // no push seen yet for this GPU inside the data: not counted either way
      const dev = Math.abs(run.idx / at.get(ps[j].to) - 1) * 100;
      samples++;
      if (dev < limit) { within++; over = 0; } else { over++; longest = Math.max(longest, over); }
      if (dev > worst) { worst = dev; worstAt = run.ts; }
    }
    return samples ? {
      gpu: g.gpu, label: g.label, runs: samples, withinPct: r2((within / samples) * 100),
      worstPct: r2(worst), worstAt: worstAt ? iso(worstAt) : null, longestOverMinutes: longest * (STEP / 60000),
    } : null;
  }).filter(Boolean);

  const inWin = ps.filter((p) => p.at >= from);
  let longestWait = 0;
  for (let i = 0; i < ps.length; i++) if (ps[i].at >= from && i > 0) longestWait = Math.max(longestWait, ps[i].at - ps[i - 1].at);
  const last = ps.at(-1);
  if (last) longestWait = Math.max(longestWait, now - last.at); // the wait still running counts
  const runs = rows.reduce((s, r) => s + r.runs, 0), ok = rows.reduce((s, r) => s + Math.round((r.withinPct / 100) * r.runs), 0);
  const worst = rows.reduce((m, r) => (r.worstPct > (m?.worstPct ?? -1) ? r : m), null);
  return {
    generatedAt: iso(now), from: iso(from), days,
    promise: { deviationPct: limit, heartbeatMinutes: HEARTBEAT / 60 },
    summary: {
      runs, withinPct: runs ? r2((ok / runs) * 100) : null,
      pushes: inWin.length, longestWaitMinutes: last ? Math.round(longestWait / 60000) : null, heartbeatKept: last ? longestWait <= HEARTBEAT * 1000 + STEP : null,
      worst: worst ? { gpu: worst.gpu, label: worst.label, pct: worst.worstPct, at: worst.worstAt } : null,
      lastPush: last ? iso(last.at) : null,
    },
    gpus: rows.sort((a, b) => a.withinPct - b.withinPct || b.worstPct - a.worstPct),
    notes: [
      `A sample is one index run. The contract counts as within the promise when its price is less than ${limit}% away from the index of that run.`,
      "The oracle is checked a couple of minutes after each run, so right after a move of 2% or more one sample is outside until the push lands. longestOverMinutes is the longest such stretch.",
      "The contract's price is rebuilt from the log of pushes, not read from the chain here. Every push is a transaction on Robinhood Chain: /v1/anchors lists them, scripts/verify.mjs checks one against the raw data.",
      "Basket indices are pushed too and are not part of this report.",
    ],
  };
}

/**
 * Attempts to push that failed, from the log the collector keeps since it started keeping one.
 * @param {{since?:number, list?:Array<{at:number, error:string}>}|null} log
 * @returns {{loggedSince:string|null, count:number|null, last:{at:string, error:string}|null}}  count is null before the log existed
 */
export function failuresIn(log, from, now) {
  if (!log || !Array.isArray(log.list)) return { loggedSince: null, count: null, last: null };
  const hit = log.list.filter((f) => f.at >= from && f.at <= now), last = hit.at(-1);
  return { loggedSince: log.since ? iso(log.since) : null, count: hit.length, last: last ? { at: iso(last.at), error: String(last.error).slice(0, 160) } : null };
}

/** @param {any} db @param {Array<{gpu:string,label:string}>} gpus @param {number} now @param {number} [days] */
export async function tracking(db, gpus, now, days = 1) {
  days = Math.max(1, Math.min(MAX_DAYS, Math.floor(days) || 1));
  const from = now - days * DAY;
  // Reach back two hours before the window: the push in force at its start is at most a heartbeat older.
  const back = from - 2 * HEARTBEAT * 1000;
  const [{ results: points }, { results: pushes }] = await Promise.all([
    db.prepare("SELECT gpu, ts, idx FROM points WHERE ts >= ? ORDER BY ts").bind(back).all(),
    db.prepare("SELECT to_ts, at FROM anchors WHERE at >= ? ORDER BY at").bind(back).all(),
  ]);
  return buildTracking(points ?? [], pushes ?? [], gpus, now, days);
}
