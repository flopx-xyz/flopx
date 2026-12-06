// Market report: what GPU prices and availability did over a period, built from the stored index runs.
// No language model: the numbers come from SQL and the sentences from fixed templates, so the same data
// always gives the same report.

import { GPU_BY_ID } from "./gpus.js";
import { median } from "./stats.js";

const DAY = 86_400_000;
const r4 = (x) => (Number.isFinite(x) ? Math.round(x * 1e4) / 1e4 : null);
const pct = (a, b) => (a > 0 && Number.isFinite(b) ? Math.round((b / a - 1) * 1000) / 10 : null);
const usd = (p) => "$" + (p < 1 ? p.toFixed(3).replace(/0$/, "") : p.toFixed(2));
const signed = (c) => (c > 0 ? "+" : "−") + Math.abs(c).toFixed(1) + "%";
/** A marketplace first seen this long after the GPU's first run joined during the period (same for leaving). */
const EDGE = 3_600_000;
/** A move smaller than this is called flat. */
export const FLAT = 1;

/**
 * Period of a report. `to` is a day, "2026-12-06": the report ends at 00:00 UTC of it and covers `days` before.
 * Without `to` it ends at the start of the current UTC day, so it never includes a half-finished day.
 */
export function reportPeriod(to, days, now = Date.now()) {
  const n = Math.min(30, Math.max(1, Math.round(Number(days) || 7)));
  let end = Math.floor(now / DAY) * DAY;
  if (to != null && to !== "") {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(to) || !Number.isFinite(Date.parse(to + "T00:00:00Z"))) return null;
    end = Math.min(Date.parse(to + "T00:00:00Z"), end);
  }
  return { from: end - n * DAY, to: end, days: n };
}

/**
 * @param {{gpu:string,n:number,lo:number,hi:number,rentable:number|null}[]} agg  per GPU over the period
 * @param {{gpu:string,ts:number,idx:number,offers:number,available:number|null}[]} first  first run of each GPU in the period
 * @param {typeof first} last  last run of each GPU in the period
 * @param {{gpu:string,provider:string,ts:number,price:number}[]} pFirst  each marketplace's first price for each GPU in the period
 * @param {typeof pFirst} pLast  and its last
 * @param {{from:number,to:number,days:number,runs?:number,names?:Record<string,string>}} o
 */
export function buildReport(agg, first, last, pFirst, pLast, o) {
  const names = o.names || {}, name = (id) => names[id] || id;
  const F = Object.fromEntries(first.map((r) => [r.gpu, r])), L = Object.fromEntries(last.map((r) => [r.gpu, r]));
  const key = (r) => r.gpu + "|" + r.provider, PL = Object.fromEntries(pLast.map((r) => [key(r), r]));
  const gpus = [];
  for (const a of agg) {
    const f = F[a.gpu], l = L[a.gpu];
    if (!f || !l || !GPU_BY_ID[a.gpu]) continue;
    // Each marketplace against itself: a source joining or leaving moves the index without the market moving.
    const all = pFirst.filter((r) => r.gpu === a.gpu && r.price > 0 && PL[key(r)]?.price > 0 && PL[key(r)].ts > r.ts)
      .map((r) => ({ provider: r.provider, name: name(r.provider), first: r4(r.price), last: r4(PL[key(r)].price), change: pct(r.price, PL[key(r)].price), since: r.ts, until: PL[key(r)].ts }));
    // A marketplace that is no longer in the index at the end (it stopped listing, or was left out as an outlier) is named, not compared.
    const same = all.filter((s) => l.ts - s.until <= EDGE);
    const joined = same.filter((s) => s.since - f.ts > EDGE).map((s) => s.name), left = all.filter((s) => l.ts - s.until > EDGE).map((s) => s.name);
    gpus.push({
      gpu: a.gpu, label: GPU_BY_ID[a.gpu].label, runs: a.n,
      first: r4(f.idx), last: r4(l.idx), change: pct(f.idx, l.idx), low: r4(a.lo), high: r4(a.hi),
      // The price move without the effect of sources joining: median of each marketplace's own change. null when there is none.
      likeForLike: same.length ? r4(median(same.map((s) => s.change))) : null,
      sameSource: same.sort((x, y) => Math.abs(y.change) - Math.abs(x.change)), joined, left,
      rentable: a.rentable == null ? null : Math.round(a.rentable * 1000) / 10,
      offers: l.offers, available: l.available ?? null,
      since: f.ts, until: l.ts,
    });
  }
  gpus.sort((x, y) => y.last - x.last);

  const moved = gpus.filter((g) => g.likeForLike != null && Math.abs(g.likeForLike) >= FLAT);
  const up = moved.filter((g) => g.likeForLike > 0).sort((x, y) => y.likeForLike - x.likeForLike).slice(0, 3);
  const down = moved.filter((g) => g.likeForLike < 0).sort((x, y) => x.likeForLike - y.likeForLike).slice(0, 3);
  const withRent = gpus.filter((g) => g.rentable != null);
  const scarce = withRent.filter((g) => g.rentable < 50).sort((x, y) => x.rentable - y.rentable).slice(0, 3);
  const plenty = withRent.filter((g) => g.rentable >= 90).length;
  const since = gpus.length ? Math.min(...gpus.map((g) => g.since)) : o.from, until = gpus.length ? Math.max(...gpus.map((g) => g.until)) : o.to;

  const line = (g) => `${g.label} ${signed(g.likeForLike)} (${g.sameSource.map((s) => `${s.name} ${usd(s.first)} → ${usd(s.last)}`).join(", ")})`;
  const summary = [];
  if (!gpus.length) summary.push("No index runs in this period.");
  else {
    if (up.length) summary.push(`Up, each marketplace against itself: ${up.map(line).join("; ")}.`);
    if (down.length) summary.push(`Down: ${down.map(line).join("; ")}.`);
    const flat = gpus.filter((g) => g.likeForLike != null && Math.abs(g.likeForLike) < FLAT).length;
    if (!up.length && !down.length) summary.push(`No GPU moved by ${FLAT}% or more on its own marketplaces.`);
    else if (flat) summary.push(`${flat} of ${gpus.length} GPUs moved less than ${FLAT}%.`);
    if (scarce.length) summary.push(`Hardest to rent: ${scarce.map((g) => `${g.label} (${g.rentable.toFixed(0)}% of listed units free on average)`).join(", ")}.`);
    if (plenty) summary.push(`${plenty} of ${withRent.length} GPUs with availability data had 90% or more of their listed units free on average.`);
    const src = gpus.filter((g) => g.joined.length || g.left.length).length;
    if (src) summary.push(`For ${src} GPUs the set of marketplaces changed during the period, so their index moved for that reason too.`);
  }
  return {
    from: o.from, to: o.to, days: o.days, fromDate: new Date(o.from).toISOString().slice(0, 10), toDate: new Date(o.to).toISOString().slice(0, 10),
    covered: { since, until, hours: Math.round((until - since) / 360000) / 10, runs: o.runs ?? null, complete: since - o.from < 3_600_000 && o.to - until < 3_600_000 },
    summary, up: up.map((g) => g.gpu), down: down.map((g) => g.gpu), scarce: scarce.map((g) => g.gpu), gpus,
    note: "Prices are USD per GPU-hour, on demand. change is of the index; likeForLike is the median of each marketplace's own change, from its first price in the period to its last, so a marketplace joining does not count as a price move. rentable is the share of listed units free, averaged over runs. Built by fixed rules from the stored runs, no language model. Not financial advice.",
  };
}

/** Reads the period from D1 and builds the report. */
export async function report(db, period) {
  const { from, to } = period;
  // SQLite returns the other columns from the row that holds the MIN or MAX.
  const prov = (fn) => `SELECT p.gpu, j.key provider, ${fn}(p.ts) ts, j.value price FROM points p, json_each(p.by_provider) j WHERE p.ts >= ?1 AND p.ts < ?2 GROUP BY p.gpu, j.key`;
  const edge = (fn) => `SELECT p.gpu, p.ts, p.idx, p.offers, p.available FROM points p JOIN (SELECT gpu, ${fn}(ts) t FROM points WHERE ts >= ?1 AND ts < ?2 GROUP BY gpu) e ON e.gpu = p.gpu AND e.t = p.ts`;
  const [agg, first, last, pf, pl, runs, lastRun] = await db.batch([
    db.prepare("SELECT gpu, COUNT(*) n, MIN(idx) lo, MAX(idx) hi, AVG(CASE WHEN available IS NOT NULL AND offers > 0 THEN 1.0 * available / offers END) rentable FROM points WHERE ts >= ?1 AND ts < ?2 GROUP BY gpu").bind(from, to),
    db.prepare(edge("MIN")).bind(from, to),
    db.prepare(edge("MAX")).bind(from, to),
    db.prepare(prov("MIN")).bind(from, to),
    db.prepare(prov("MAX")).bind(from, to),
    db.prepare("SELECT COUNT(*) n FROM runs WHERE ts >= ?1 AND ts < ?2").bind(from, to),
    db.prepare("SELECT providers FROM runs WHERE ts < ?1 ORDER BY ts DESC LIMIT 1").bind(to),
  ]);
  const names = {};
  try { for (const p of JSON.parse(lastRun.results?.[0]?.providers || "[]")) names[p.id] = p.name; } catch { /* ids are shown instead */ }
  return buildReport(agg.results ?? [], first.results ?? [], last.results ?? [], pf.results ?? [], pl.results ?? [], { ...period, runs: runs.results?.[0]?.n ?? null, names });
}
