// Who reads the API: one counter per day, endpoint and kind of caller. Nothing about the caller is kept:
// no address, no user agent, no key. The user agent is looked at once to pick one of five words, then dropped.
//
//   site     a page of flopx.xyz calling its own API
//   browser  a person's browser, from somewhere else
//   bot      a crawler or an AI agent that names itself
//   program  everything else: curl, a script, a client library, a contract's keeper
//   check    our own checks, which send the user agent "flopx-check" so they are not mistaken for use

const HOSTS = new Set(["flopx.xyz", "www.flopx.xyz"]);
const BOT = /bot\b|crawl|spider|slurp|preview|gptbot|chatgpt|oai-search|claude|anthropic|perplexity|bytespider|ccbot|facebookexternalhit|bingpreview|headless/i;

/** Endpoints with something variable in the path are counted under one name. Anything unknown is "other". */
const SHAPES = [
  [/^\/v1\/history\/[^/]+$/, "/v1/history/{gpu}"],
  [/^\/v1\/raw\/[^/]+$/, "/v1/raw/{ts}"],
  [/^\/v1\/anchors\/[^/]+$/, "/v1/anchors/{root}"],
  [/^\/v1\/alerts\/[^/]+$/, "/v1/alerts/{id}"],
  [/^\/badge\/[^/]+$/, "/badge/{gpu}"],
];
const PLAIN = /^\/v1\/[a-z0-9]+(\/[a-z0-9]+){0,2}$/;

/** @param {string} pathname @returns {string|null} null when the path is not part of the API */
export function endpoint(pathname) {
  const p = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  if (!p.startsWith("/v1/") && !p.startsWith("/badge/")) return null;
  for (const [re, name] of SHAPES) if (re.test(p)) return name;
  return PLAIN.test(p) && p.length <= 40 ? p : "other";
}

/** @param {Request} request */
export function callerKind(request) {
  const ua = request.headers.get("user-agent") || "";
  if (/flopx-check/i.test(ua)) return "check";
  for (const h of ["origin", "referer"]) {
    try { if (HOSTS.has(new URL(request.headers.get(h) || "").hostname)) return "site"; } catch {}
  }
  if (BOT.test(ua)) return "bot";
  if (/^mozilla\//i.test(ua) && (request.headers.get("sec-fetch-mode") || request.headers.get("accept-language"))) return "browser";
  return "program";
}

// Products that read the index may add ?src=<name> to their requests so their calls can be told apart.
// Only names on this list are kept; any other value is counted as "other", so the table cannot fill with junk.
export const SOURCES = ["octio", "siro", "idlex", "attesta", "omen", "tensorgrid", "autonomo", "scrooge", "stockpit"];

/** The product a request says it comes from: a listed name, "other" for an unlisted one, null when it says nothing. @param {Request} request */
export function source(request) {
  const v = new URL(request.url).searchParams.get("src");
  if (v == null || v === "") return null;
  const k = v.toLowerCase();
  return SOURCES.includes(k) ? k : "other";
}

/** What to count for this request, or null. Preflights are not use. @param {Request} request */
export function hit(request, now = Date.now()) {
  if (request.method === "OPTIONS") return null;
  const path = endpoint(new URL(request.url).pathname);
  return path ? { day: new Date(now).toISOString().slice(0, 10), path, kind: callerKind(request) } : null;
}

/** Add one to the counter. Never throws: counting must not break an answer. @param {any} db @param {Request} request */
export async function count(db, request, now = Date.now()) {
  try {
    const h = hit(request, now);
    if (!h || !db) return;
    await db.prepare("INSERT INTO api_hits (day, path, kind, n) VALUES (?, ?, ?, 1) ON CONFLICT(day, path, kind) DO UPDATE SET n = n + 1")
      .bind(h.day, h.path, h.kind).run();
    // a second counter for requests that name their product; our own checks are left out
    const src = h.kind === "check" ? null : source(request);
    if (src) await db.prepare("INSERT INTO api_src (day, src, path, n) VALUES (?, ?, ?, 1) ON CONFLICT(day, src, path) DO UPDATE SET n = n + 1")
      .bind(h.day, src, h.path).run();
  } catch {}
}

/**
 * @param {Array<{day:string, path:string, kind:string, n:number}>} rows
 * @returns per day and per endpoint totals, with our own checks kept apart
 */
export function summarize(rows) {
  const KINDS = ["site", "browser", "bot", "program"];
  const blank = () => ({ total: 0, site: 0, browser: 0, bot: 0, program: 0, checks: 0 });
  /** @type {Record<string, any>} */ const days = {}, paths = {};
  const all = blank();
  for (const r of rows) {
    const n = Number(r.n) || 0, d = (days[r.day] ??= blank()), p = (paths[r.path] ??= blank());
    for (const t of [d, p, all]) { if (r.kind === "check") t.checks += n; else if (KINDS.includes(r.kind)) { t[r.kind] += n; t.total += n; } }
  }
  return {
    total: all,
    days: Object.entries(days).sort(([a], [b]) => (a < b ? -1 : 1)).map(([day, v]) => ({ day, ...v })),
    endpoints: Object.entries(paths).sort(([, a], [, b]) => b.total - a.total || b.checks - a.checks).map(([path, v]) => ({ path, ...v })),
    note: "total leaves out our own checks. site = pages of flopx.xyz calling the API; the other three are outside use.",
  };
}

/**
 * @param {Array<{day:string, src:string, path:string, n:number}>} rows
 * @returns calls per product: total, per day and per endpoint
 */
export function bySource(rows) {
  /** @type {Record<string, {total:number, days:Record<string, number>, paths:Record<string, number>}>} */ const out = {};
  for (const r of rows) {
    const n = Number(r.n) || 0, o = (out[r.src] ??= { total: 0, days: {}, paths: {} });
    o.total += n; o.days[r.day] = (o.days[r.day] ?? 0) + n; o.paths[r.path] = (o.paths[r.path] ?? 0) + n;
  }
  return Object.entries(out).sort(([, a], [, b]) => b.total - a.total).map(([src, v]) => ({ src, ...v }));
}
