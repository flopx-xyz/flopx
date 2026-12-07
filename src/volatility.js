// How much each GPU's index moves: a description of what already happened, not a forecast.
// Built from the hourly table (mean of the index over the runs of each hour), so moves inside an hour are averaged out.
// Only hours of the current index method are used: a change of method moves the index without the market moving.

export const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** First full hour of index method v4 (2026-12-07 09:00 UTC). Method v3 ran from 2026-12-05 16:00 UTC. */
export const METHOD_SINCE = Date.UTC(2026, 11, 7, 9);
export const MAX_DAYS = 30;
/** Fewer hours than this in a window: the numbers are left out rather than guessed. */
export const MIN_HOURS = 6;
/** Range of the last 24 hours, in percent: below CALM the GPU is "calm", from JUMPY up it is "jumpy". */
export const CALM = 2, JUMPY = 10;

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 1e4) / 1e4;
const iso = (ms) => new Date(ms).toISOString();
const q = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];

/** @param {Array<{t:number, v:number}>} a  hours of one GPU, oldest first */
function describe(a) {
  if (a.length < MIN_HOURS) return null;
  let low = a[0], high = a[0];
  /** @type {Array<{pct:number, at:number}>} */ const moves = [];
  for (let i = 0; i < a.length; i++) {
    if (a[i].v < low.v) low = a[i];
    if (a[i].v > high.v) high = a[i];
    // Only consecutive hours: across a hole in the data a move is not an hourly move.
    if (i && a[i].t - a[i - 1].t === HOUR && a[i - 1].v > 0) moves.push({ pct: (a[i].v / a[i - 1].v - 1) * 100, at: a[i].t });
  }
  const abs = moves.map((m) => Math.abs(m.pct)).sort((x, y) => x - y);
  const big = moves.reduce((m, x) => (Math.abs(x.pct) > Math.abs(m.pct) ? x : m), { pct: 0, at: 0 });
  return {
    hours: a.length, from: iso(a[0].t), to: iso(a.at(-1).t + HOUR),
    low: r4(low.v), high: r4(high.v), rangePct: low.v > 0 ? r2((high.v / low.v - 1) * 100) : null,
    changePct: a[0].v > 0 ? r2((a.at(-1).v / a[0].v - 1) * 100) : null,
    hourly: abs.length ? {
      medianPct: r2(q(abs, 0.5)), p90Pct: r2(q(abs, 0.9)),
      over1pctShare: Math.round((abs.filter((x) => x > 1).length / abs.length) * 100),
      biggest: r2(big.pct) !== 0 ? { pct: r2(big.pct), at: iso(big.at) } : null,
    } : null,
  };
}

/**
 * @param {Array<{gpu:string, t:number, v:number}>} rows  hourly average index, any order, t = hour start (ms)
 * @param {Array<{id:string, label:string}>} gpus  catalogue, for labels and order
 * @param {number} now
 * @param {number} [days]  the long window, 1 to MAX_DAYS
 */
export function buildVolatility(rows, gpus, now, days = 7) {
  days = Math.max(1, Math.min(MAX_DAYS, Math.floor(days) || 7));
  const end = Math.floor(now / HOUR) * HOUR; // the hour in progress is not complete: left out
  const start = Math.min(end, Math.max(end - days * DAY, METHOD_SINCE)); // right after a change of method: an empty window, not a negative one
  /** @type {Record<string, Array<{t:number, v:number}>>} */ const by = {};
  for (const r of rows) {
    const t = Number(r.t), v = Number(r.v);
    if (t >= start && t < end && v > 0) (by[r.gpu] ??= []).push({ t, v });
  }
  const label = Object.fromEntries(gpus.map((g) => [g.id, g.label]));
  const list = Object.entries(by).map(([gpu, a]) => {
    a.sort((x, y) => x.t - y.t);
    if (end - a.at(-1).t > HOUR) return null; // no price in the last complete hour: not listed
    const long = describe(a), day = describe(a.filter((x) => x.t >= end - DAY));
    const range = day?.rangePct ?? null;
    const state = range == null ? null : range < CALM ? "calm" : range < JUMPY ? "moving" : "jumpy";
    return {
      gpu, label: label[gpu] ?? gpu, index: r4(a.at(-1).v), state,
      window: state == null ? null : state === "calm" ? "run" : state === "moving" ? "1h" : "24h",
      day, period: long,
    };
  }).filter(Boolean).sort((a, b) => (b.day?.rangePct ?? -1) - (a.day?.rangePct ?? -1) || a.gpu.localeCompare(b.gpu));
  const count = (s) => list.filter((g) => g.state === s).length;
  return {
    generatedAt: iso(now), from: iso(start), to: iso(end), days, hours: Math.round((end - start) / HOUR),
    methodSince: iso(METHOD_SINCE),
    summary: { gpus: list.length, calm: count("calm"), moving: count("moving"), jumpy: count("jumpy") },
    gpus: list,
    rule: `state is read from the range of the last 24 hours, (high / low - 1): under ${CALM}% calm, under ${JUMPY}% moving, otherwise jumpy. window is a rule of thumb for a settlement price: calm - one run is enough, moving - the 1h mean, jumpy - the 24h mean.`,
    notes: [
      "Hourly values are the mean of the index over the runs of the hour, so moves inside an hour are averaged out; the raw 5-minute series is at /v1/history/{gpu}.",
      "Only hours of the current index method are used. The history is short: read these numbers as a description of the last days, not as a property of the GPU.",
      "A source joining or dropping out can move the index of a GPU with few sources. Since method v4 a source with no data keeps its last price for 24 hours, which removed most of those moves; what remains is real for anyone who settles on the index, so it is counted.",
      "Nothing here is a forecast or advice.",
    ],
  };
}

/** @param {any} db @param {Array<{id:string,label:string}>} gpus @param {number} now @param {number} [days] */
export async function volatility(db, gpus, now, days = 7) {
  days = Math.max(1, Math.min(MAX_DAYS, Math.floor(days) || 7));
  const since = Math.max(Math.floor(now / HOUR) * HOUR - days * DAY, METHOD_SINCE);
  const { results } = await db.prepare("SELECT gpu, t, v FROM hourly WHERE t >= ? ORDER BY t").bind(since).all();
  return buildVolatility(results ?? [], gpus, now, days);
}
