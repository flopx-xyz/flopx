// FLOPX index method (v4):
//  1. Every observation is a price per single GPU per hour, in USD.
//  2. Per GPU and provider, drop offers outside [0.25x, 4x] of that provider's median
//     (broken listings, placeholder prices), then take the provider median.
//  3. v2: each provider's price is the median of its run medians over the last hour (smooth()).
//     A provider missing from one run keeps its last hour of prices, so a listing that blinks out
//     for five minutes does not move the index.
//     v4: after that hour the provider's price is held: its smoothed price at its last run with data stays in
//     the median for up to HOLD_MS (24 hours), marked as held with the time of that run. A marketplace that
//     lists a GPU on and off no longer swings the index between "median of three" and "median of two".
//     After 24 hours without data it drops out.
//  4. v3: a provider whose price for a GPU is outside [0.25x, 4x] of the median of all providers' prices for
//     that GPU is left out (only with three or more providers: with two there is no telling which one is off).
//     Step 2 cannot catch a provider whose only listing is a placeholder: inside that provider there is
//     nothing to compare it with.
//  5. The GPU's index is the median of the remaining provider prices: each provider gets one vote,
//     so a marketplace with thousands of listings cannot outvote a cloud with a list price.
// See docs/methodology.md.

import { GPU_BY_ID } from "./gpus.js";
import { median, round4 } from "./stats.js";

export const METHOD_VERSION = 4;
/** Step 3, v4: how long a provider with no data keeps its last smoothed price in the median. */
export const HOLD_MS = 24 * 3_600_000;
/** Step 4: how far a provider may sit from the other providers before it is left out. */
export const CROSS_LOW = 0.25, CROSS_HIGH = 4;

/**
 * Step 4. Providers whose price is outside [CROSS_LOW, CROSS_HIGH] x the median of all providers' prices.
 * The median of all of them (not "of the others"): with three providers, one wild price must not make the two
 * sane ones look wrong. Fewer than three providers: none.
 * @param {Record<string, number>} byProvider @returns {string[]} provider ids to leave out
 */
export function crossOutliers(byProvider) {
  const ps = Object.keys(byProvider);
  if (ps.length < 3) return [];
  const m = median(ps.map((p) => byProvider[p]));
  return ps.filter((p) => byProvider[p] < m * CROSS_LOW || byProvider[p] > m * CROSS_HIGH);
}
/** How far back smooth() looks. */
export const SMOOTH_MS = 3_600_000;

/**
 * @typedef {{provider:string,gpu:string|null,price:number,count?:number,available?:number,region?:string}} Observation
 *   count = GPUs listed, available = GPUs rentable right now (when the source reports it)
 * @typedef {{gpu:string,label:string,vram:number,tier:string,index:number,min:number,max:number,
 *   providers:number,offers:number,available:number|null,byProvider:Record<string,number>,
 *   rawByProvider?:Record<string,number>, dropped?:number, droppedSample?:{provider:string,price:number}[]}} IndexRow
 *   byProvider = the prices the index is the median of; rawByProvider = this run's provider medians (v2)
 */

/**
 * @param {Observation[]} observations
 * @returns {IndexRow[]}
 */
export function computeIndex(observations) {
  /** @type {Map<string, Map<string, Observation[]>>} */
  const groups = new Map();
  for (const o of observations) {
    if (!o.gpu || !GPU_BY_ID[o.gpu] || !(o.price > 0) || !Number.isFinite(o.price)) continue;
    if (!groups.has(o.gpu)) groups.set(o.gpu, new Map());
    const byP = groups.get(o.gpu);
    if (!byP.has(o.provider)) byP.set(o.provider, []);
    byP.get(o.provider).push(o);
  }

  /** @type {IndexRow[]} */
  const rows = [];
  for (const [gpu, byP] of groups) {
    /** @type {Record<string, number>} */
    const byProvider = {};
    /** @type {Record<string, {min:number, max:number, offers:number, available:number|null}>} */
    const parts = {};
    let offers = 0, min = Infinity, max = -Infinity, dropped = 0;
    /** @type {{provider:string, price:number}[]} */
    const droppedSample = [];
    // GPUs rentable right now; null when no source reports availability for this GPU.
    let available = null;
    for (const [provider, obs] of byP) {
      const m0 = median(obs.map((o) => o.price));
      const kept = obs.filter((o) => o.price >= m0 * 0.25 && o.price <= m0 * 4);
      for (const o of obs) if (!kept.includes(o)) { dropped++; if (droppedSample.length < 5) droppedSample.push({ provider, price: round4(o.price) }); }
      if (!kept.length) continue;
      byProvider[provider] = round4(median(kept.map((o) => o.price)));
      const part = (parts[provider] = { min: Infinity, max: -Infinity, offers: 0, available: null });
      for (const o of kept) {
        part.offers += o.count ?? 1;
        if (Number.isFinite(o.available)) part.available = (part.available ?? 0) + Math.min(o.available, o.count ?? o.available);
        part.min = Math.min(part.min, o.price); part.max = Math.max(part.max, o.price);
        offers += o.count ?? 1;
        if (Number.isFinite(o.available)) available = (available ?? 0) + Math.min(o.available, o.count ?? o.available);
        min = Math.min(min, o.price);
        max = Math.max(max, o.price);
      }
    }
    const meds = Object.values(byProvider);
    if (!meds.length) continue;
    const g = GPU_BY_ID[gpu];
    rows.push({
      gpu, label: g.label, vram: g.vram, tier: g.tier,
      index: round4(median(meds)), min: round4(min), max: round4(max),
      providers: meds.length, offers, available, byProvider, dropped, droppedSample, parts,
    });
  }
  const order = Object.keys(GPU_BY_ID);
  return rows.sort((a, b) => order.indexOf(a.gpu) - order.indexOf(b.gpu));
}

/**
 * Method v2: smooth each provider's price over the last hour of runs.
 * Method v4 (hold > 0): a provider with no data in that hour keeps the smoothed price of its last run with data
 * for up to `hold` ms. That price is the median of its run medians over the hour ending at that run, so it can
 * be recomputed from raw runs alone: `history` must then reach back hold + SMOOTH_MS.
 * @param {IndexRow[]} rows  this run, from computeIndex()
 * @param {Array<{gpu:string, ts:number, raw:Record<string,number>}>} history  earlier runs' raw provider medians
 * @param {number} at  this run's time (unix ms)
 * @param {number} [hold]  0 = methods v2 and v3 (no hold)
 * @returns {IndexRow[]}  byProvider holds the prices the index is the median of, rawByProvider this run's medians,
 *   held = [{provider, price, since}] for the prices that are held
 */
export function smooth(rows, history, at, hold = 0) {
  /** @type {Map<string, Map<string, number[]>>} */
  const past = new Map();
  /** gpu -> provider -> [ts, price] of every earlier run inside the hold window, for step 3 of v4 */
  /** @type {Map<string, Map<string, Array<[number, number]>>>} */
  const older = new Map();
  for (const h of history) {
    if (!(h.ts < at) || !h.raw) continue;
    const recent = at - h.ts < SMOOTH_MS;
    if (!recent && !(hold > 0 && at - h.ts <= hold + SMOOTH_MS)) continue;
    for (const [p, v] of Object.entries(h.raw)) {
      if (!(v > 0)) continue;
      if (recent) {
        if (!past.has(h.gpu)) past.set(h.gpu, new Map());
        const byP = past.get(h.gpu);
        if (!byP.has(p)) byP.set(p, []);
        byP.get(p).push(v);
      } else {
        if (!older.has(h.gpu)) older.set(h.gpu, new Map());
        const byP = older.get(h.gpu);
        if (!byP.has(p)) byP.set(p, []);
        byP.get(p).push([h.ts, v]);
      }
    }
  }
  return rows.map((r) => {
    const byP = past.get(r.gpu) ?? new Map();
    const names = new Set([...Object.keys(r.byProvider), ...byP.keys()]);
    /** @type {Record<string, number>} */
    const sm = {};
    for (const p of [...names].sort()) {
      const xs = [...(byP.get(p) ?? []), ...(r.byProvider[p] != null ? [r.byProvider[p]] : [])];
      if (xs.length) sm[p] = round4(median(xs));
    }
    // step 3, v4: a provider with no data for an hour keeps the smoothed price of its last run with data
    /** @type {{provider:string, price:number, since:number}[]} */
    const held = [];
    for (const [p, list] of [...(older.get(r.gpu) ?? new Map())].sort(([a], [b]) => (a < b ? -1 : 1))) {
      if (sm[p] != null) continue;
      const last = Math.max(...list.map(([ts]) => ts));
      if (at - last > hold) continue;
      const price = round4(median(list.filter(([ts]) => last - ts < SMOOTH_MS).map(([, v]) => v)));
      sm[p] = price;
      held.push({ provider: p, price, since: last });
    }
    // step 4: leave out a provider that sits far from the rest
    const out = crossOutliers(sm);
    const excluded = out.map((p) => ({ provider: p, price: sm[p] }));
    for (const p of out) delete sm[p];
    const meds = Object.values(sm);
    let { min, max, offers, available } = r;
    if (out.length && r.parts) {
      // range, offers and availability again, from the providers that stayed
      min = Infinity; max = -Infinity; offers = 0; available = null;
      for (const [p, x] of Object.entries(r.parts)) {
        if (out.includes(p)) continue;
        min = Math.min(min, x.min); max = Math.max(max, x.max); offers += x.offers;
        if (x.available != null) available = (available ?? 0) + x.available;
      }
    }
    const { parts, ...rest } = r;
    // GPUs listed and free at each provider in this run. A held provider has no offers this run, so it is absent.
    const supply = parts ? Object.fromEntries(Object.entries(parts).map(([p, x]) => [p, { listed: x.offers, free: x.available }])) : null;
    return {
      ...rest, ...(supply ? { supply } : {}), index: round4(median(meds)), providers: meds.length, byProvider: sm, rawByProvider: r.byProvider,
      min: round4(Math.min(min, ...meds)), max: round4(Math.max(max, ...meds)), offers, available,
      ...(excluded.length ? { excluded } : {}),
      ...(held.some((h) => !out.includes(h.provider)) ? { held: held.filter((h) => !out.includes(h.provider)) } : {}),
    };
  });
}
