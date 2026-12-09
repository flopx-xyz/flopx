// Price check: where does a quoted GPU-hour price sit among the offers listed right now?
import { GPUS } from "./gpus.js";

const norm = (s) => String(s ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");

/** Resolve "h100", "H100 SXM", "rtx-4090" to a GPU id; the first match in catalogue order wins. */
export function findGpuId(q) {
  const k = norm(q);
  if (!k) return null;
  const hit = GPUS.find((g) => norm(g.id) === k) || GPUS.find((g) => norm(g.label) === k) || GPUS.find((g) => norm(g.id).startsWith(k) || norm(g.label).startsWith(k));
  return hit ? hit.id : null;
}

const r2 = (v) => Math.round(v * 100) / 100, r4 = (v) => Math.round(v * 1e4) / 1e4;

/**
 * Place one price among the listed offers of a GPU. Counted in GPUs listed, not in listings,
 * so one host with 40 GPUs weighs more than a host with one.
 * @param {Array<[string, string, number, number, number|null]>} observations  raw run: [marketplace, gpu, price, listed, free]
 * @param {{gpu:string, label:string, index:number, excluded?:string[]}} row  the GPU's row of the current index
 * @param {number} price  USD per GPU-hour to check
 * @param {Record<string,string>} [names]  marketplace id -> display name
 */
export function priceCheck(observations, row, price, names = {}) {
  const out = new Set(row.excluded ?? []);
  const offers = observations
    .filter((o) => o[1] === row.gpu && o[2] > 0 && !out.has(o[0]))
    .map(([m, , p, listed]) => ({ m, p, n: Math.max(1, Math.round(Number(listed) || 1)) }))
    .sort((a, b) => a.p - b.p);
  const units = offers.reduce((s, o) => s + o.n, 0);
  const base = { gpu: row.gpu, label: row.label, price, index: row.index, vsIndexPct: row.index > 0 ? r2((price / row.index - 1) * 100) : null, units, marketplaces: new Set(offers.map((o) => o.m)).size };
  if (!units) return { ...base, verdict: "no-offers", cheaperThanPct: null, dearerThanPct: null, cheapest: null, dearest: null, levels: [], byMarketplace: [], thin: true };
  let above = 0, below = 0;
  for (const o of offers) { if (o.p > price) above += o.n; else if (o.p < price) below += o.n; }
  const cheapest = offers[0].p, dearest = offers[offers.length - 1].p;
  /** @type {Map<number, number>} */
  const lv = new Map();
  for (const o of offers) lv.set(r4(o.p), (lv.get(r4(o.p)) ?? 0) + o.n);
  /** @type {Record<string, {cheapest:number, units:number}>} */
  const by = {};
  for (const o of offers) { by[o.m] ??= { cheapest: o.p, units: 0 }; by[o.m].units += o.n; }
  return {
    ...base,
    // share of listed GPUs asking more than this price, and less than it
    cheaperThanPct: Math.round((above / units) * 100),
    dearerThanPct: Math.round((below / units) * 100),
    verdict: price < cheapest ? "below-all" : price > dearest ? "above-all" : above / units >= 0.5 ? "cheaper-than-most" : below / units >= 0.5 ? "dearer-than-most" : "middle",
    cheapest, dearest,
    levels: [...lv.entries()].map(([p, n]) => [p, n]),
    byMarketplace: Object.entries(by).map(([id, v]) => ({ marketplace: id, name: names[id] ?? id, cheapest: v.cheapest, units: v.units })).sort((a, b) => a.cheapest - b.cheapest),
    // too few GPUs listed for the share to mean much
    thin: units < 10,
  };
}
