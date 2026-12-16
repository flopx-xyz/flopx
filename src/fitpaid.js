// The detailed model-fit answer, sold per call through a gateway (Siro). The free /v1/fit stays as it is.
// On top of it: which single marketplace can fill a setup and at what price, every quantization side by side,
// and where today's price sits in the recent range. The gateway takes the payment; this side only checks its secret.
import { MODELS, MODEL_BY_ID, QUANT, requiredGb, fit } from "./fit.js";
import { METHOD_SINCE, MIN_HOURS, HOUR } from "./volatility.js";

const DAY = 24 * HOUR;
export const RANGE_DAYS = 30;
const SETUPS = 6; // per quantization
const MONTH_HOURS = 730;
const BODY_MAX = 4096;
/** The one input answered without the secret, for the gateway's test call. */
export const SAMPLE = { model: "llama-3.1-70b", ctx: 8192, batch: 1 };

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 1e4) / 1e4;
const iso = (ms) => new Date(ms).toISOString();

export class InputError extends Error {}

/** A whole number in a range, or the default when the field is absent. */
function whole(v, name, dflt, min, max) {
  if (v == null || v === "") return dflt;
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw new InputError(`${name} must be a whole number from ${min} to ${max}`);
  return n;
}

/** @param {any} b  the JSON body: {model} or {gb}, with optional ctx and batch. gb wins over model. */
export function parseInput(b) {
  if (!b || typeof b !== "object" || Array.isArray(b)) throw new InputError("send a JSON object");
  if (b.gb != null && b.gb !== "") {
    const gb = Number(b.gb);
    if (!(gb > 0 && Number.isFinite(gb))) throw new InputError("gb must be a number above 0");
    return { gb };
  }
  const model = String(b.model ?? "").trim().toLowerCase();
  if (!Object.hasOwn(MODEL_BY_ID, model)) throw new InputError("model must be one of " + MODELS.map((m) => m.id).join(", ") + "; for any other model send gb, the memory it needs in GB");
  return { model, ctx: whole(b.ctx, "ctx", 8192, 256, 1_000_000), batch: whole(b.batch, "batch", 1, 1, 256) };
}

/**
 * Low, high and mean of each GPU's hourly index, and how much of the time it was cheaper than now.
 * Only full hours of the current index method: a change of method moves the index without the market moving.
 * @param {Array<{gpu:string, t:number, v:number}>} rows
 */
export function ranges(rows, now) {
  const end = Math.floor(now / HOUR) * HOUR, start = Math.max(end - RANGE_DAYS * DAY, METHOD_SINCE);
  /** @type {Record<string, Array<{t:number, v:number}>>} */ const by = {};
  for (const r of rows) { const t = Number(r.t), v = Number(r.v); if (t >= start && t < end && v > 0) (by[r.gpu] ??= []).push({ t, v }); }
  return (gpu, index) => {
    const a = by[gpu];
    if (!a || a.length < MIN_HOURS) return null;
    const v = a.map((x) => x.v), from = Math.min(...a.map((x) => x.t));
    return { from: iso(from), days: Math.round(((end - from) / DAY) * 10) / 10, hours: a.length, low: r4(Math.min(...v)), high: r4(Math.max(...v)), mean: r4(v.reduce((s, x) => s + x, 0) / v.length),
      cheaperHoursPct: Math.round((v.filter((x) => x < index).length / v.length) * 100) };
  };
}

/** One setup with the marketplaces that price this GPU. A marketplace fills it only when it alone has enough free GPUs. */
function detail(s, g, names, range) {
  const held = Object.fromEntries((g.held ?? []).map((h) => [h.provider, h.since]));
  const marketplaces = Object.entries(g.byProvider).map(([id, price]) => {
    const free = g.supply?.[id]?.free ?? null;
    return { id, name: names[id] ?? id, perGpuHour: r4(price), perHour: r2(price * s.count), freeGpus: free, enoughFree: free == null ? null : free >= s.count, ...(held[id] ? { priceFrom: held[id] } : {}) };
  }).sort((a, b) => a.perGpuHour - b.perGpuHour);
  // A held price is the last one seen before the marketplace went quiet: shown, never recommended.
  const best = marketplaces.find((m) => m.enoughFree && !m.priceFrom);
  return {
    gpu: s.gpu, label: s.label, count: s.count, vramGb: s.vram,
    index: { perGpuHour: r4(g.index), perHour: r2(g.index * s.count), perMonth: Math.round(g.index * s.count * MONTH_HOURS) },
    cheapest: best ? { id: best.id, name: best.name, perHour: best.perHour, perMonth: Math.round(best.perGpuHour * s.count * MONTH_HOURS), belowIndexPct: r2((1 - best.perGpuHour / g.index) * 100) } : null,
    marketplaces, range: range(g.gpu, g.index),
  };
}

/**
 * @param {ReturnType<typeof parseInput>} input
 * @param {{updatedAt:string, providers:Array<{id:string,name:string}>, gpus:any[]}} data  the live index
 * @param {Array<{gpu:string,t:number,v:number}>} hourly
 */
export function detailedFit(input, data, hourly, now) {
  const names = Object.fromEntries(data.providers.map((p) => [p.id, p.name])), byId = Object.fromEntries(data.gpus.map((g) => [g.gpu, g])), range = ranges(hourly, now);
  const size = (needGb, quant) => {
    const all = fit(data.gpus, needGb.total, { limit: data.gpus.length }).map((s) => detail(s, byId[s.gpu], names, range));
    // Setups one marketplace can fill now come first, cheapest first; the rest follow by index price.
    all.sort((a, b) => (a.cheapest ? 0 : 1) - (b.cheapest ? 0 : 1) || (a.cheapest ? a.cheapest.perHour - b.cheapest.perHour : a.index.perHour - b.index.perHour));
    return { ...(quant ? { quant } : {}), needGb, setupsFound: all.length, setups: all.slice(0, SETUPS) };
  };
  const options = input.gb != null ? [size({ total: input.gb })]
    : Object.keys(QUANT).map((q) => size(requiredGb(MODEL_BY_ID[input.model], { quant: q, ctx: input.ctx, batch: input.batch }), q));
  let pick = null;
  for (const o of options) { const s = o.setups[0]; if (s?.cheapest && (!pick || s.cheapest.perHour < pick.perHour)) pick = { ...(o.quant ? { quant: o.quant } : {}), gpu: s.gpu, label: s.label, count: s.count, marketplace: s.cheapest.name, perHour: s.cheapest.perHour }; }
  return {
    input, updatedAt: data.updatedAt, currency: "USD", cheapestNow: pick, options,
    notes: [
      "A setup is 1, 2, 4 or 8 identical GPUs. Memory is an estimate for serving: weights, KV cache and 10% overhead, on 92% of the VRAM. Test before you commit.",
      "cheapestNow compares price only. A lower quantization needs less memory and can lower the quality of the answers.",
      "A marketplace price is the median of its offers smoothed over an hour, not a quote: single offers can be cheaper or dearer.",
      "freeGpus counts free GPUs across the whole marketplace, not in one machine. Check that the GPUs you rent can work together.",
      "range covers up to 30 days of hourly index prices, only since the current index method began: from and days say how much. It describes the past, it is not a forecast.",
    ],
    method: "https://flopx.xyz/methodology",
  };
}

/**
 * Compares digests, so the time taken says nothing about the secret. Spaces and line breaks around the stored
 * value are dropped: a secret pasted into a dashboard easily gains one, and a header never carries it.
 */
export async function secretMatches(given, secret) {
  given = given?.trim(); secret = secret?.trim();
  if (!given || !secret) return false;
  const d = async (s) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  const [a, b] = await Promise.all([d(given), d(secret)]);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

// The hourly table changes once an hour and is the heavy read here, so an isolate keeps it for ten minutes.
/** @type {WeakMap<object, {at:number, rows:any[]}>} */ const kept = new WeakMap();
async function hourlyRows(db, now) {
  const k = kept.get(db);
  if (k && now - k.at < 600_000) return k.rows;
  const { results } = await db.prepare("SELECT gpu, t, v FROM hourly WHERE t >= ?").bind(Math.max(now - RANGE_DAYS * DAY - HOUR, METHOD_SINCE)).all();
  const rows = results ?? [];
  kept.set(db, { at: now, rows });
  return rows;
}

/**
 * @param {Request} request @param {any} db @param {(db:any)=>Promise<any>} latestIndex @param {boolean} trusted  the gateway's secret was right
 * @returns {Promise<{status:number, body:any}>}
 */
export async function answer(request, db, latestIndex, trusted, now = Date.now()) {
  // Without the secret only the gateway's test call is answered, and only with the fixed sample.
  const sample = !trusted && request.headers.get("x-siro-test") === "1";
  if (!trusted && !sample) return { status: 401, body: { error: "this route is sold through a gateway and takes its calls only. The free version is GET /v1/fit" } };
  let input;
  try {
    const text = await request.text();
    if (text.length > BODY_MAX) throw new InputError("the body is too long");
    let body; try { body = JSON.parse(text); } catch { throw new InputError("send a JSON object"); }
    input = parseInput(body);
  } catch (e) { if (e instanceof InputError) return { status: 400, body: { error: e.message } }; throw e; }
  const data = await latestIndex(db);
  if (!data) return { status: 503, body: { error: "no data yet" } };
  const out = detailedFit(sample ? SAMPLE : input, data, await hourlyRows(db, now), now);
  return { status: 200, body: sample ? { sample: true, ...out } : out };
}
