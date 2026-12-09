// What moved an index series: the prices, or the set of marketplaces it is the median of.
import { median } from "./stats.js";

const pct = (a, b) => Math.round((b / a - 1) * 1e4) / 100;
const MAX_CHANGES = 20;

/**
 * Read a time-ordered series of one GPU and separate the two reasons its index moves.
 * indexChange is the plain first-to-last move. likeForLike is the median of each marketplace's own move,
 * from its first price in the series to its last, so a marketplace joining or leaving does not count as a price move.
 * @param {{ts:number, idx:number, by:Record<string, number>}[]} rows  sorted by ts; by = marketplace prices the index is the median of
 * @param {Record<string, string>} [names]  marketplace id -> display name
 */
export function seriesMoves(rows, names = {}) {
  const name = (id) => names[id] ?? id;
  if (rows.length < 2) return { indexChange: null, likeForLike: null, sameSource: [], sourceChanges: [], sourceChangesTotal: 0 };
  /** @type {Record<string, {first:number, last:number, since:number, until:number}>} */
  const seen = {};
  const changes = [];
  let prev = null;
  for (const r of rows) {
    const ids = Object.keys(r.by).filter((id) => r.by[id] > 0);
    for (const id of ids) {
      if (!seen[id]) seen[id] = { first: r.by[id], last: r.by[id], since: r.ts, until: r.ts };
      else { seen[id].last = r.by[id]; seen[id].until = r.ts; }
    }
    if (prev) {
      const joined = ids.filter((id) => !(id in prev.by)), left = Object.keys(prev.by).filter((id) => !ids.includes(id));
      if (joined.length || left.length) {
        changes.push({ at: new Date(r.ts).toISOString(), joined: joined.map(name), left: left.map(name), before: prev.idx, after: r.idx, changePct: prev.idx > 0 ? pct(prev.idx, r.idx) : null });
      }
    }
    prev = r;
  }
  const sameSource = Object.entries(seen)
    .filter(([, s]) => s.until > s.since && s.first > 0)
    .map(([id, s]) => ({ provider: id, name: name(id), first: s.first, last: s.last, change: pct(s.first, s.last) }));
  const first = rows[0].idx, last = rows[rows.length - 1].idx;
  return {
    indexChange: first > 0 ? pct(first, last) : null,
    likeForLike: sameSource.length ? Math.round(median(sameSource.map((s) => s.change)) * 100) / 100 : null,
    sameSource,
    // newest first; a long series can have many, so only the latest are listed
    sourceChanges: changes.reverse().slice(0, MAX_CHANGES),
    sourceChangesTotal: changes.length,
  };
}
