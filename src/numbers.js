// FLOPX in numbers: counts of what the index machinery has actually done, each one recountable from a public endpoint.
// Payments are not counted here: only XFLOP burns, which are public on-chain.

const FIVE_MIN = 300_000;

/**
 * Last runs as a heartbeat: [ts, sources that answered, sources asked].
 * @param {Array<{ts:number, providers:string}>} rows newest first
 */
export function heartbeat(rows) {
  return rows.map((r) => {
    let list = [];
    try { list = JSON.parse(String(r.providers)); } catch {}
    return [Number(r.ts), list.filter((p) => p.ok).length, list.length];
  }).reverse();
}

/** Share of expected 5-minute runs that happened between first and now, in percent with one decimal. */
export function coverage(runs, first, now) {
  if (!runs || !first || now <= first) return null;
  const expected = Math.floor((now - first) / FIVE_MIN) + 1;
  return Math.min(100, Math.round((runs / expected) * 1000) / 10);
}

/** @param {D1Database} db */
export async function stats(db, now = Date.now()) {
  const one = (sql, ...b) => db.prepare(sql).bind(...b).first().catch(() => null);
  const [r, p, raw, an, sw, asks, burns, day, beat, ranges] = await Promise.all([
    one("SELECT COUNT(*) AS n, MIN(ts) AS first, MAX(ts) AS last FROM runs"),
    one("SELECT COUNT(*) AS n, COUNT(DISTINCT gpu) AS gpus, SUM(offers) AS offers FROM points"),
    one("SELECT COUNT(*) AS n, SUM(LENGTH(data)) AS bytes, MIN(ts) AS first FROM raw_runs"),
    one("SELECT COUNT(*) AS n, SUM(runs) AS runs, MIN(at) AS first FROM anchors"),
    one("SELECT COUNT(*) AS n FROM token_swaps"),
    one("SELECT SUM(n) AS n FROM ask_usage"),
    one("SELECT COUNT(*) AS n, SUM(usd_micro) AS micro FROM x402_payments WHERE asset = 'XFLOP'"),
    one("SELECT COUNT(*) AS n FROM runs WHERE ts >= ?", now - 86_400_000),
    db.prepare("SELECT ts, providers FROM runs ORDER BY ts DESC LIMIT 288").all().catch(() => ({ results: [] })),
    db.prepare("SELECT gpu, MIN(idx) AS lo, MAX(idx) AS hi FROM points WHERE gpu IN ('B200','H200','H100_SXM','A100_SXM','RTX5090','RTX4090') AND idx > 0 GROUP BY gpu").all().catch(() => ({ results: [] })),
  ]);
  const n = (x) => Number(x ?? 0);
  const first = n(r?.first) || null;
  return {
    updatedAt: new Date(now).toISOString(),
    since: first ? new Date(first).toISOString() : null,
    daysLive: first ? Math.floor((now - first) / 86_400_000) + 1 : 0,
    index: { runs: n(r?.n), runs24h: n(day?.n), coverage: coverage(n(r?.n), first, now), prices: n(p?.n), gpus: n(p?.gpus), offersRead: n(p?.offers) },
    proof: { rawRuns: n(raw?.n), rawBytes: n(raw?.bytes), since: raw?.first ? new Date(n(raw.first)).toISOString() : null, anchors: n(an?.n), runsAnchored: n(an?.runs), firstAnchor: an?.first ? new Date(n(an.first)).toISOString() : null },
    token: { swapsLogged: n(sw?.n), burnsByUse: n(burns?.n) },
    usage: { aiQuestions: n(asks?.n) },
    ranges: (ranges.results ?? []).map((x) => ({ gpu: x.gpu, low: Math.round(x.lo * 1e4) / 1e4, high: Math.round(x.hi * 1e4) / 1e4 })),
    heartbeat: heartbeat(beat.results ?? []),
    recount: { runs: "/v1/raw?from=<ms>&to=<ms>", anchors: "/v1/anchors", prices: "/v1/history/{gpu}", burns: "/v1/token/burns", status: "/v1/status" },
  };
}
