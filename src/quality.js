// Data quality report: how much each GPU's index can be trusted right now.
// Built from what the collector already stores: the last 24 hours of points and runs,
// plus the latest run's dropped offers (kv "quality", written after each run).

const DAY = 86_400_000;

/** Latest-run detail kept in kv: dropped offers and raw provider medians per GPU. @param {Array<any>} rows */
export const qualitySnapshot = (at, rows) => ({
  at, gpus: Object.fromEntries(rows.map((r) => [r.gpu, { dropped: r.dropped ?? 0, droppedSample: r.droppedSample ?? [] }])),
});

/**
 * @param {{gpus:any[], updatedAt:string, method:number}} idx  latestIndex()
 * @param {Array<{gpu:string, ts:number, idx:number, providers:number, held?:string|null}>} points  last 24 hours, oldest first;
 *   held = JSON {provider: ts} when the index of that run includes a held price (method v4)
 * @param {Array<{ts:number, providers:string}>} runs  last 24 hours
 * @param {{at:number, gpus:Record<string,{dropped:number, droppedSample:any[]}>}|null} snap
 */
export function buildQuality(idx, points, runs, snap, now = Date.now()) {
  /** @type {Record<string, {id:string, name:string, ok:number, total:number, offers:number[]}>} */
  const src = {};
  for (const r of runs) {
    let list = [];
    try { list = JSON.parse(String(r.providers)); } catch {}
    for (const x of list) {
      const s = (src[x.id] ??= { id: x.id, name: x.name, ok: 0, total: 0, offers: [] });
      s.total++; if (x.ok) { s.ok++; s.offers.push(Number(x.observations) || 0); }
    }
  }
  /** @type {Record<string, {n:number, single:number, held:number, moves10:number, maxMove:number, prev:number|null}>} */
  const h = {};
  for (const p of points) {
    const g = (h[p.gpu] ??= { n: 0, single: 0, held: 0, moves10: 0, maxMove: 0, prev: null });
    g.n++; if (p.providers <= 1) g.single++;
    if (p.held && p.held !== "{}") g.held++;
    if (g.prev > 0) { const m = Math.abs(p.idx - g.prev) / g.prev; if (m > 0.1) g.moves10++; g.maxMove = Math.max(g.maxMove, m); }
    g.prev = p.idx;
  }
  const r1 = (x) => Math.round(x * 10) / 10;
  const gpus = idx.gpus.map((g) => {
    const hist = h[g.gpu] ?? { n: 0, single: 0, held: 0, moves10: 0, maxMove: 0 };
    const heldNow = (g.held ?? []).map((x) => x.provider);
    const heldShare = hist.n ? Math.round((hist.held / hist.n) * 100) : null;
    const d = snap?.gpus?.[g.gpu] ?? { dropped: 0, droppedSample: [] };
    const sources = Object.keys(g.byProvider ?? {});
    const spread = g.min > 0 ? g.max / g.min : null;
    const flags = [];
    if (sources.length <= 1) flags.push("single source");
    if (hist.moves10 > 6) flags.push("jumpy");
    if (spread != null && spread > 3) flags.push("wide range");
    if (g.available === 0) flags.push("none rentable");
    if (heldNow.length) flags.push("held price");
    else if (heldShare > 50) flags.push("often held");
    return {
      gpu: g.gpu, label: g.label, index: g.index, sources, providers: sources.length,
      offers: g.offers, available: g.available ?? null,
      spread: spread == null ? null : r1(spread),
      droppedNow: d.dropped, droppedSample: d.droppedSample,
      runs24h: hist.n, singleSourceShare24h: hist.n ? Math.round((hist.single / hist.n) * 100) : null,
      heldNow, heldShare24h: heldShare,
      movesOver10pct24h: hist.moves10, maxMovePct24h: r1(hist.maxMove * 100),
      flags,
    };
  });
  return {
    updatedAt: idx.updatedAt, method: idx.method, generatedAt: new Date(now).toISOString(), window: "24h",
    summary: {
      gpus: gpus.length,
      singleSource: gpus.filter((g) => g.providers <= 1).map((g) => g.gpu),
      droppedNow: gpus.reduce((a, g) => a + g.droppedNow, 0),
      heldNow: gpus.filter((g) => g.heldNow.length).map((g) => g.gpu),
      runs24h: runs.length, expectedRuns24h: Math.round(DAY / 300_000),
    },
    sources: Object.values(src).map((s) => ({
      id: s.id, name: s.name, uptime24h: s.total ? r1((s.ok / s.total) * 100) : null, runs: s.total,
      medianOffers: s.offers.length ? [...s.offers].sort((a, b) => a - b)[s.offers.length >> 1] : null,
    })),
    gpus,
    notes: [
      "Offers below 0.25x or above 4x of their provider's median are dropped before the median is taken.",
      "Since method v2 each provider's price is its median over the last hour, so moves between runs are smaller than in raw data.",
      "A single-source GPU is only as good as that one source: treat its index as a list price, not a market.",
      "Since method v4 a source with no listing keeps its last price in the index for up to 24 hours. heldNow names such sources; heldShare24h is the share of the last 24 hours' runs whose index included a held price. A GPU that is often held is priced from an old quote much of the time.",
    ],
  };
}
