// Basket indices: the GPU rental market in one number.
//
// A basket is a fixed list of GPUs. Its level is 100 x the geometric mean of each GPU's price relative
// (hourly average index / that GPU's base price). The base is the first full hour of index method v2,
// so every basket reads 100.00 there. Equal weights: a 1% move in any component moves the basket the same.
// A component with no price in an hour keeps its last price; before its first price it is left out.
// One GPU cannot jerk a basket: inside a basket a GPU's price moves at most STEP_CAP per hour toward its
// real price (a source dropping out can swing a single GPU by 50% in one run; the basket follows over hours).

/** First full hour of index method v2 (2026-12-04 13:00 UTC). */
export const BASE_TS = Date.UTC(2026, 11, 4, 13);
export const HOUR = 3_600_000;
/** Largest hourly move of one component inside a basket. */
export const STEP_CAP = 0.05;
/** Prefix of basket ids where they sit next to GPU ids (oracle, alerts). */
export const IDX = "IDX_";

export const BASKETS = [
  { id: "COMPUTE", label: "FLOPX Compute", note: "Datacenter and consumer GPUs together", gpus: ["B200", "H200", "H100_SXM", "A100_SXM", "L40S", "RTX5090", "RTX4090", "RTX3090"] },
  { id: "DATACENTER", label: "FLOPX Datacenter", note: "The GPUs that train and serve large models", gpus: ["B200", "H200", "H100_SXM", "A100_SXM", "L40S"] },
  { id: "CONSUMER", label: "FLOPX Consumer", note: "RTX cards rented by the hour", gpus: ["RTX5090", "RTX4090", "RTX3090"] },
];
export const BASKET_GPUS = [...new Set(BASKETS.flatMap((b) => b.gpus))];

const r2 = (x) => Math.round(x * 100) / 100;

/**
 * @param {Array<{gpu:string,t:number,v:number}>} rows hourly average index per GPU, any order, t = hour start (ms)
 * @returns {{base:{at:string,prices:Record<string,number>}, baskets:Array<{id:string,label:string,note:string,gpus:string[],level:number|null,change24h:number|null,high:number|null,low:number|null,series:Array<[number,number]>}>}}
 */
export function buildBaskets(rows, baskets = BASKETS, baseTs = BASE_TS) {
  /** @type {Record<string, Map<number, number>>} */
  const by = {};
  for (const r of rows) if (r.v > 0 && r.t >= baseTs) (by[r.gpu] ??= new Map()).set(r.t, r.v);
  const hours = [...new Set(rows.filter((r) => r.t >= baseTs).map((r) => r.t))].sort((a, b) => a - b);
  // base price: the GPU's price in the base hour, or its first price after it
  const base = {};
  for (const [gpu, m] of Object.entries(by)) base[gpu] = m.get(baseTs) ?? m.get([...m.keys()].sort((a, b) => a - b)[0]);
  const out = baskets.map((b) => {
    const last = {}, series = [];
    for (const t of hours) {
      let sum = 0, n = 0;
      for (const g of b.gpus) {
        const v = by[g]?.get(t);
        if (v) last[g] = last[g] ? Math.min(Math.max(v, last[g] * (1 - STEP_CAP)), last[g] * (1 + STEP_CAP)) : v;
        if (last[g] && base[g]) { sum += Math.log(last[g] / base[g]); n++; }
      }
      if (n) series.push([t, r2(100 * Math.exp(sum / n))]);
    }
    const lv = series.at(-1), day = lv ? series.findLast((p) => p[0] <= lv[0] - 24 * HOUR) : null;
    const vals = series.map((p) => p[1]);
    return { id: b.id, label: b.label, note: b.note, gpus: b.gpus, level: lv ? lv[1] : null,
      change24h: lv && day ? r2((lv[1] / day[1] - 1) * 100) : null,
      high: vals.length ? Math.max(...vals) : null, low: vals.length ? Math.min(...vals) : null, series };
  });
  return { base: { at: new Date(baseTs).toISOString(), level: 100, prices: Object.fromEntries(Object.entries(base).map(([g, v]) => [g, Math.round(v * 1e4) / 1e4])) }, baskets: out };
}

/** Baskets as index-like rows ("IDX_COMPUTE"), for the oracle and alerts. Level in place of a price. */
export function basketRows(result) {
  return (result?.baskets ?? []).filter((b) => b.level > 0).map((b) => ({ gpu: IDX + b.id, label: b.label, index: b.level, min: b.level, max: b.level, providers: b.gpus.length, available: null, basket: true }));
}

/** A basket of the caller's own GPUs (2 to 12), same method and base as the built-in ones. @param {D1Database} db @param {string[]} gpus */
export async function customBasket(db, gpus, label = "Custom", now = Date.now()) {
  const q = gpus.map(() => "?").join(",");
  const { results } = await db.prepare(`SELECT gpu, (ts / ${HOUR}) * ${HOUR} AS t, AVG(idx) AS v FROM points WHERE ts >= ? AND gpu IN (${q}) GROUP BY gpu, t`).bind(BASE_TS, ...gpus).all();
  const r = buildBaskets(results ?? [], [{ id: "CUSTOM", label, note: gpus.join(", "), gpus }]);
  return { updatedAt: new Date(now).toISOString(), method: "equal-weight geometric mean of hourly price relatives, base 100; a component moves at most 5% per hour", base: r.base, basket: r.baskets[0] };
}

/** @param {D1Database} db */
export async function baskets(db, now = Date.now()) {
  const q = BASKET_GPUS.map(() => "?").join(",");
  const { results } = await db.prepare(`SELECT gpu, (ts / ${HOUR}) * ${HOUR} AS t, AVG(idx) AS v FROM points WHERE ts >= ? AND gpu IN (${q}) GROUP BY gpu, t`).bind(BASE_TS, ...BASKET_GPUS).all();
  // the running hour is partial: keep it, it is the live level
  return { updatedAt: new Date(now).toISOString(), method: "equal-weight geometric mean of hourly price relatives, base 100; a component moves at most 5% per hour", ...buildBaskets(results ?? []) };
}
