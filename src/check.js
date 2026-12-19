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
/**
 * Rent `count` GPUs taking the cheapest listed ones first: what that costs per hour and on average.
 * @param {{p:number, n:number}[]} offers  sorted by price @param {number} count @param {number} price  the quote to compare with
 */
function fill(offers, count, price) {
  let left = count, cost = 0, top = null;
  for (const o of offers) { if (!left) break; const take = Math.min(left, o.n); cost += take * o.p; left -= take; top = o.p; }
  const filled = count - left;
  if (!filled) return { count, filled: 0, enough: false, avgPrice: null, topPrice: null, perHour: null, quotePerHour: r2(price * count), vsQuotePct: null };
  const avg = cost / filled;
  return {
    count, filled, enough: left === 0,
    // the average of the cheapest `filled` GPUs, and the dearest one you would have to take
    avgPrice: r4(avg), topPrice: top,
    perHour: r2(cost), quotePerHour: r2(price * filled),
    vsQuotePct: r2((price / avg - 1) * 100),
  };
}

/**
 * @param {number} [count]  how many GPUs you need; adds `fill`
 */
export function priceCheck(observations, row, price, names = {}, count = 0) {
  const out = new Set(row.excluded ?? []);
  const offers = observations
    .filter((o) => o[1] === row.gpu && o[2] > 0 && !out.has(o[0]))
    .map(([m, , p, listed]) => ({ m, p, n: Math.max(1, Math.round(Number(listed) || 1)) }))
    .sort((a, b) => a.p - b.p);
  const units = offers.reduce((s, o) => s + o.n, 0);
  const base = { gpu: row.gpu, label: row.label, price, index: row.index, vsIndexPct: row.index > 0 ? r2((price / row.index - 1) * 100) : null, units, marketplaces: new Set(offers.map((o) => o.m)).size };
  if (!units) return { ...base, verdict: "no-offers", cheaperThanPct: null, dearerThanPct: null, cheapest: null, dearest: null, levels: [], byMarketplace: [], thin: true, ...(count > 0 ? { fill: fill([], count, price) } : {}) };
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
    ...(count > 0 ? { fill: fill(offers, count, price) } : {}),
  };
}

const STEPS = [10, 25, 50, 75, 90, 100];

/**
 * The other way round from priceCheck: how many of the listed GPUs a max price reaches,
 * and the max price that reaches a given share. A GPU is reached when it asks the max or less.
 * @param {Array<[string, string, number, number, number|null]>} observations  raw run
 * @param {{gpu:string, label:string, index:number, excluded?:string[]}} row
 * @param {number} [max]  USD per GPU-hour; adds `max`
 */
export function priceReach(observations, row, max = 0) {
  const out = new Set(row.excluded ?? []);
  const offers = observations
    .filter((o) => o[1] === row.gpu && o[2] > 0 && !out.has(o[0]))
    .map(([m, , p, listed]) => ({ m, p, n: Math.max(1, Math.round(Number(listed) || 1)) }))
    .sort((a, b) => a.p - b.p);
  const units = offers.reduce((s, o) => s + o.n, 0);
  const vs = (p) => (row.index > 0 ? r2((p / row.index - 1) * 100) : null);
  const base = { gpu: row.gpu, label: row.label, index: row.index, units, marketplaces: new Set(offers.map((o) => o.m)).size };
  const at = (p) => {
    const hit = offers.filter((o) => o.p <= p), n = hit.reduce((s, o) => s + o.n, 0);
    return { price: p, units: n, reachPct: units ? Math.round((n / units) * 100) : null, vsIndexPct: vs(p), marketplaces: new Set(hit.map((o) => o.m)).size };
  };
  if (!units) return { ...base, cheapest: null, dearest: null, ladder: [], levels: [], thin: true, ...(max > 0 ? { max: at(max) } : {}) };
  /** @type {Map<number, number>} */
  const lv = new Map();
  for (const o of offers) lv.set(r4(o.p), (lv.get(r4(o.p)) ?? 0) + o.n);
  const levels = [...lv.entries()];
  // the lowest listed price at which at least this share of the GPUs asks that much or less
  const ladder = STEPS.map((pct) => {
    let n = 0, price = levels[levels.length - 1][0];
    for (const [p, u] of levels) { n += u; if (n * 100 >= pct * units) { price = p; break; } }
    return { reachPct: pct, price, units: n, vsIndexPct: vs(price) };
  });
  return {
    ...base, cheapest: offers[0].p, dearest: offers[offers.length - 1].p,
    ladder, ...(max > 0 ? { max: at(max) } : {}),
    levels: levels.map(([p, n]) => [p, n]),
    thin: units < 10,
  };
}
