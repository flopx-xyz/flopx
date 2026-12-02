// FLOPX index method (v1):
//  1. Every observation is a price per single GPU per hour, in USD.
//  2. Per GPU and provider, drop offers outside [0.25x, 4x] of that provider's median
//     (broken listings, placeholder prices), then take the provider median.
//  3. The GPU's index is the median of provider medians: each provider gets one vote,
//     so a marketplace with thousands of listings cannot outvote a cloud with a list price.
// See docs/methodology.md.

import { GPU_BY_ID } from "./gpus.js";
import { median, round4 } from "./stats.js";

export const METHOD_VERSION = 1;

/**
 * @typedef {{provider:string,gpu:string|null,price:number,count?:number,available?:number,region?:string}} Observation
 *   count = GPUs listed, available = GPUs rentable right now (when the source reports it)
 * @typedef {{gpu:string,label:string,vram:number,tier:string,index:number,min:number,max:number,
 *   providers:number,offers:number,available:number|null,byProvider:Record<string,number>}} IndexRow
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
    let offers = 0, min = Infinity, max = -Infinity;
    // GPUs rentable right now; null when no source reports availability for this GPU.
    let available = null;
    for (const [provider, obs] of byP) {
      const m0 = median(obs.map((o) => o.price));
      const kept = obs.filter((o) => o.price >= m0 * 0.25 && o.price <= m0 * 4);
      if (!kept.length) continue;
      byProvider[provider] = round4(median(kept.map((o) => o.price)));
      for (const o of kept) {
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
      providers: meds.length, offers, available, byProvider,
    });
  }
  const order = Object.keys(GPU_BY_ID);
  return rows.sort((a, b) => order.indexOf(a.gpu) - order.indexOf(b.gpu));
}
