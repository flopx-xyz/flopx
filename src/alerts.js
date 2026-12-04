// Price alerts: "POST my webhook when the H100 SXM index goes below $2.50".
//
// An alert belongs to an API key's wallet. After each collection run the oracle trigger reads the latest
// index and checks every alert. An alert fires once when its condition becomes true, then waits until the
// condition is false again before it can fire again (no repeat every five minutes).
// Each webhook body is signed: X-FLOPX-Signature: sha256=<hex HMAC-SHA256 of the raw body with the alert's secret>.
import { GPU_BY_ID } from "./gpus.js";

/** Alerts per wallet by tier. */
export const ALERT_LIMITS = { free: 5, supporter: 15, holder: 50, pro: 200 };
/** Webhooks sent per check at most (one Worker invocation has a subrequest limit). */
export const MAX_SENDS = 25;
/** An alert whose webhook failed this many times in a row is switched off. */
export const MAX_FAILS = 20;
const TIMEOUT_MS = 5000;

export class AlertError extends Error {}

/** Only public https URLs: no IP literals, localhost or internal names. @param {unknown} u */
export function checkWebhook(u) {
  let url;
  try { url = new URL(String(u ?? "")); } catch { throw new AlertError("webhook must be a URL"); }
  if (url.protocol !== "https:") throw new AlertError("webhook must use https");
  if (String(u).length > 500) throw new AlertError("webhook URL is too long (500 characters at most)");
  if (url.username || url.password) throw new AlertError("webhook URL must not contain credentials");
  const h = url.hostname.toLowerCase();
  if (!h.includes(".") || h.startsWith("[") || /^[\d.]+$/.test(h) || /(^|\.)(localhost|local|internal|lan|home|arpa)$/.test(h))
    throw new AlertError("webhook must be a public host name");
  if (url.port && url.port !== "443") throw new AlertError("webhook must use the default https port");
  return url.toString();
}

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const randomHex = (n) => hex(crypto.getRandomValues(new Uint8Array(n)));

/** HMAC-SHA256 of body with secret, as "sha256=<hex>". @param {string} secret @param {string} body */
export async function sign(secret, body) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return "sha256=" + hex(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(body)));
}

const pub = (r) => ({
  id: r.id, gpu: r.gpu, [r.op]: r.price, webhook: r.url, armed: !!r.armed, active: !!r.active,
  created: new Date(r.created).toISOString(), lastFired: r.last_fired ? new Date(r.last_fired).toISOString() : null,
  fires: r.fires, lastStatus: r.last_status ?? null,
});

/**
 * @param {D1Database} db @param {{address:string, tier:string}} acc
 * @param {{gpu?:string, below?:number, above?:number, webhook?:string}} body
 */
export async function createAlert(db, acc, body, now = Date.now()) {
  const gpu = String(body?.gpu ?? "").toUpperCase();
  if (!GPU_BY_ID[gpu]) throw new AlertError("unknown gpu, see /v1/gpus");
  const hasB = body.below != null, hasA = body.above != null;
  if (hasB === hasA) throw new AlertError("send exactly one of below or above (USD per GPU-hour)");
  const op = hasB ? "below" : "above", price = Number(hasB ? body.below : body.above);
  if (!(price > 0 && price < 1000)) throw new AlertError("price must be between 0 and 1000 USD per GPU-hour");
  const url = checkWebhook(body.webhook);
  const limit = ALERT_LIMITS[acc.tier] ?? ALERT_LIMITS.free;
  const n = await db.prepare("SELECT COUNT(*) AS n FROM alerts WHERE owner = ?").bind(acc.address).first();
  if (Number(n?.n ?? 0) >= limit) throw new AlertError(`alert limit reached: ${limit} for tier ${acc.tier}`);
  const id = "al_" + randomHex(8), secret = "whsec_" + randomHex(24);
  await db.prepare("INSERT INTO alerts (id, owner, gpu, op, price, url, secret, armed, active, created, fires, fails) VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1, ?, 0, 0)")
    .bind(id, acc.address, gpu, op, price, url, secret, now).run();
  return { ...pub({ id, gpu, op, price, url, armed: 1, active: 1, created: now, last_fired: null, fires: 0 }), secret };
}

/** @param {D1Database} db @param {string} owner */
export async function listAlerts(db, owner) {
  const { results } = await db.prepare("SELECT * FROM alerts WHERE owner = ? ORDER BY created").bind(owner).all();
  return (results ?? []).map(pub);
}

/** @param {D1Database} db @param {string} owner @param {string} id @returns {Promise<boolean>} */
export async function deleteAlert(db, owner, id) {
  const r = await db.prepare("DELETE FROM alerts WHERE id = ? AND owner = ?").bind(id, owner).run();
  return Number(r?.meta?.changes ?? 0) > 0;
}

/** True when the alert's condition holds for this price. */
export const holds = (a, price) => (a.op === "below" ? price <= a.price : price >= a.price);

/**
 * Check every active alert against the latest index and POST the ones that just became true.
 * @param {D1Database} db @param {typeof fetch} fetchFn
 * @param {{updatedAt:string, method:number, gpus:Array<{gpu:string,label:string,index:number,min:number,max:number,providers:number,available:number|null}>}} idx
 * @returns {Promise<{sent:number, failed:number, rearmed:number}>}
 */
export async function checkAlerts(db, fetchFn, idx, now = Date.now()) {
  const byGpu = Object.fromEntries(idx.gpus.map((g) => [g.gpu, g]));
  const { results } = await db.prepare("SELECT * FROM alerts WHERE active = 1").all();
  const due = [], rearm = [];
  for (const a of results ?? []) {
    const g = byGpu[a.gpu];
    if (!g || !(g.index > 0)) continue;
    if (holds(a, g.index)) { if (a.armed) due.push([a, g]); }
    else if (!a.armed) rearm.push(a.id);
  }
  const stmts = rearm.map((id) => db.prepare("UPDATE alerts SET armed = 1 WHERE id = ?").bind(id));
  let sent = 0, failed = 0;
  const outcomes = await Promise.all(due.slice(0, MAX_SENDS).map(async ([a, g]) => {
    const body = JSON.stringify({
      type: "flopx.price_alert", alert: a.id, gpu: g.gpu, label: g.label, condition: { [a.op]: a.price },
      index: g.index, min: g.min, max: g.max, providers: g.providers, available: g.available ?? null,
      updatedAt: idx.updatedAt, method: idx.method, page: `https://flopx.xyz/gpu?id=${g.gpu}`,
    });
    let status = 0;
    try {
      const r = await fetchFn(a.url, {
        method: "POST", redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: { "content-type": "application/json", "user-agent": "flopx-alerts/1 (+https://flopx.xyz/docs#alerts)", "x-flopx-alert": a.id, "x-flopx-signature": await sign(a.secret, body) },
        body,
      });
      status = r.status;
    } catch { status = 0; }
    return { a, status, ok: status >= 200 && status < 300 };
  }));
  for (const { a, status, ok } of outcomes) {
    if (ok) {
      sent++;
      stmts.push(db.prepare("UPDATE alerts SET armed = 0, last_fired = ?, fires = fires + 1, fails = 0, last_status = ? WHERE id = ?").bind(now, status, a.id));
    } else {
      failed++;
      // stays armed so the next run retries; switched off after MAX_FAILS failures in a row
      stmts.push(db.prepare("UPDATE alerts SET fails = fails + 1, last_status = ?, active = CASE WHEN fails + 1 >= ? THEN 0 ELSE 1 END WHERE id = ?").bind(status, MAX_FAILS, a.id));
    }
  }
  if (stmts.length) await db.batch(stmts);
  return { sent, failed, rearmed: rearm.length };
}
