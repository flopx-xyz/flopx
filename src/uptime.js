// History for the status page: which index runs happened and which did not, day by day, since the first run.
// The index runs every 5 minutes, so every 5-minute slot since launch either has a run or is a missed one.
// Built from the `runs` table only; nothing here is written by hand except INCIDENTS.

export const STEP = 300_000;
const DAY = 86_400_000;
/** A run starts a few seconds after its slot opens; a slot younger than this is not counted as missed yet. */
const GRACE = 90_000;
export const MAX_DAYS = 90;

/** Outages, written by hand after the fact. Times are UTC. Newest first. */
export const INCIDENTS = [
  {
    date: "2026-12-06", from: "2026-12-06T07:35:00Z", to: "2026-12-06T07:45:00Z", minutes: 10,
    title: "API down for about ten minutes, one index run missed",
    what: "Every /v1/ endpoint answered 500 and the 07:40 UTC index run was not stored.",
    cause: "The database hit its daily read limit: basket indices re-read every point since their base date on each oracle run, and a heavy verification run came on top.",
    fix: "Baskets are built from an hourly table, GET answers are cached at the edge, and the database moved to a plan without the daily limit (v0.32.1).",
  },
];

const iso = (ms) => new Date(ms).toISOString();
const pct = (ok, total) => (total ? Math.round((ok / total) * 10000) / 100 : null);

/**
 * @param {Array<{ts:number, providers?:string}>} runs  any order
 * @param {Array<{at:number}>} pushes  oracle pushes, any order
 * @param {number} now  unix ms
 * @param {number} [days]  how many days back, today included
 */
export function buildHistory(runs, pushes, now, days = 30) {
  days = Math.max(1, Math.min(MAX_DAYS, Math.floor(days) || 30));
  const lastSlot = Math.floor((now - GRACE) / STEP);
  const today = Math.floor(now / DAY);
  const have = new Map(); // slot -> providers JSON
  for (const r of runs) have.set(Math.floor(Number(r.ts) / STEP), r.providers ?? "[]");
  const firstRun = have.size ? Math.min(...have.keys()) : null;
  const since = Math.max(firstRun ?? lastSlot + 1, (today - days + 1) * (DAY / STEP));

  /** @type {Array<any>} */ const out = [];
  /** @type {Array<{from:string, to:string, runs:number}>} */ const gaps = [];
  /** @type {Record<string, {id:string, name:string, ok:number, total:number}>} */ const src = {};
  let gapFrom = null, ok = 0, expected = 0;
  const perDay = DAY / STEP;
  const closeGap = (slot) => { if (gapFrom !== null) { gaps.push({ from: iso(gapFrom * STEP), to: iso(slot * STEP), runs: slot - gapFrom }); gapFrom = null; } };
  for (let slot = since; slot <= lastSlot; slot++) {
    const d = Math.floor(slot / perDay);
    let day = out.at(-1);
    if (!day || day.d !== d) out.push((day = { d, date: iso(d * DAY).slice(0, 10), runs: 0, expected: 0, missed: 0, pushes: 0 }));
    day.expected++; expected++;
    const p = have.get(slot);
    if (p === undefined) { day.missed++; gapFrom ??= slot; continue; }
    closeGap(slot);
    day.runs++; ok++;
    let list = [];
    try { list = JSON.parse(String(p)); } catch {}
    for (const x of list) { const s = (src[x.id] ??= { id: x.id, name: x.name, ok: 0, total: 0 }); s.total++; if (x.ok) s.ok++; }
  }
  closeGap(lastSlot + 1);

  const at = pushes.map((p) => Number(p.at)).filter((t) => t >= since * STEP).sort((a, b) => a - b);
  let longest = 0;
  for (let i = 0; i < at.length; i++) {
    const day = out.find((x) => x.d === Math.floor(at[i] / DAY));
    if (day) day.pushes++;
    if (i) longest = Math.max(longest, at[i] - at[i - 1]);
  }
  const first = firstRun === null ? null : iso(firstRun * STEP);
  return {
    generatedAt: iso(now), since: out.length ? iso(since * STEP) : null, firstRun: first, stepMinutes: STEP / 60000,
    runs: ok, expected, missed: expected - ok, uptime: pct(ok, expected),
    days: out.map(({ d, ...x }) => ({ ...x, uptime: pct(x.runs, x.expected), partial: x.expected < perDay })),
    gaps: gaps.reverse(),
    sources: Object.values(src).map((s) => ({ id: s.id, name: s.name, ok: s.ok, runs: s.total, uptime: pct(s.ok, s.total) })),
    oracle: { pushes: at.length, firstPush: at.length ? iso(at[0]) : null, longestGapMinutes: at.length > 1 ? Math.round(longest / 60000) : null, heartbeatMinutes: 60 },
    incidents: INCIDENTS.filter((i) => Date.parse(i.to) >= since * STEP),
    note: "A slot is five minutes. A run counts for the slot it started in; a slot with no stored run is a missed run, whatever the reason. Oracle pushes are counted since on-chain proof began (4 Dec 2026). Incidents are written by hand after the fact.",
  };
}

/** @param {any} db @param {number} now @param {number} [days] */
export async function history(db, now, days = 30) {
  days = Math.max(1, Math.min(MAX_DAYS, Math.floor(days) || 30));
  const since = (Math.floor(now / DAY) - days + 1) * DAY;
  const [{ results: runs }, { results: pushes }] = await Promise.all([
    db.prepare("SELECT ts, providers FROM runs WHERE ts >= ? ORDER BY ts").bind(since).all(),
    db.prepare("SELECT at FROM anchors WHERE at >= ? ORDER BY at").bind(since).all().catch(() => ({ results: [] })),
  ]);
  return buildHistory(runs ?? [], pushes ?? [], now, days);
}
