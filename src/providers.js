// Sub-indices by provider: the same GPU priced on each marketplace, side by side with the index.
// Built from what the index already stores per run (by_provider = each provider's smoothed median for a GPU).

const r4 = (x) => Math.round(x * 1e4) / 1e4;
const r1 = (x) => Math.round(x * 10) / 10;
const median = (a) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : null; };

/**
 * @param {{updatedAt:string, gpus:Array<{gpu:string,label:string,index:number,byProvider:Record<string,number>}>, providers:Array<{id:string,name:string,ok:boolean}>}} idx
 */
export function providersView(idx) {
  const rows = idx.gpus.filter((g) => g.index > 0).map((g) => {
    const by = Object.fromEntries(Object.entries(g.byProvider ?? {}).filter(([, v]) => v > 0).map(([k, v]) => [k, r4(v)]));
    const vals = Object.values(by), lo = Math.min(...vals), hi = Math.max(...vals);
    const cheapest = vals.length > 1 ? Object.keys(by).find((k) => by[k] === lo) : null;
    // method v3: providers left out of this GPU's index for sitting far from the rest, with the price they showed
    const excluded = Object.fromEntries((g.excluded ?? []).filter((p) => g.rawByProvider?.[p] > 0).map((p) => [p, r4(g.rawByProvider[p])]));
    return { gpu: g.gpu, label: g.label, index: g.index, byProvider: by, cheapest, spread: vals.length > 1 ? r1((hi / lo - 1) * 100) : null, excluded };
  });
  const providers = idx.providers.map((p) => {
    const mine = rows.filter((r) => r.byProvider[p.id] != null);
    const shared = mine.filter((r) => Object.keys(r.byProvider).length > 1);
    return {
      id: p.id, name: p.name, ok: p.ok, gpus: mine.length,
      cheapestOn: rows.filter((r) => r.cheapest === p.id).length,
      // median of (provider price / index - 1) over GPUs that other providers price too: below 0 = cheaper than the index
      vsIndex: shared.length ? r1(median(shared.map((r) => (r.byProvider[p.id] / r.index - 1) * 100))) : null,
    };
  });
  return { updatedAt: idx.updatedAt, note: "Each provider's own price per GPU-hour (median of its offers, smoothed over one hour) next to the FLOPX index. vsIndex and spread are percentages.", providers, gpus: rows };
}

/**
 * Hourly (or raw) series of one GPU per provider plus the index.
 * @param {Array<{t:number, idx:number, by_provider:string}>} points oldest first
 * @param {number} bucket ms; 0 = every run
 */
export function providerSeries(points, bucket) {
  /** @type {Map<number, {n:number, idx:number, by:Record<string,{s:number,n:number}>}>} */
  const m = new Map();
  for (const p of points) {
    const t = bucket ? Math.floor(p.t / bucket) * bucket : p.t;
    const b = m.get(t) ?? { n: 0, idx: 0, by: {} };
    b.n++; b.idx += p.idx;
    let by = {};
    try { by = JSON.parse(p.by_provider || "{}"); } catch {}
    for (const [k, v] of Object.entries(by)) if (v > 0) { (b.by[k] ??= { s: 0, n: 0 }).s += v; b.by[k].n++; }
    m.set(t, b);
  }
  const ts = [...m.keys()].sort((a, b) => a - b), series = {};
  for (const t of ts) for (const [k, v] of Object.entries(m.get(t).by)) (series[k] ??= []).push([t, r4(v.s / v.n)]);
  return { index: ts.map((t) => [t, r4(m.get(t).idx / m.get(t).n)]), providers: series };
}
