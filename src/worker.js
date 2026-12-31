// Cloudflare Worker: cron collector + read-only public API + static site.
import { collect } from "./collect.js";
import { GPUS, GPU_BY_ID, HEADLINE, onOracle } from "./gpus.js";
import { METHOD_VERSION, SMOOTH_MS, HOLD_MS, smooth } from "./indexer.js";
import { buildQuality, qualitySnapshot } from "./quality.js";
import { tokenPrices } from "./tokens.js";
import { rawRecord, sha256, anchorRoot, encodeAnchor, RAW_RETENTION } from "./proof.js";
import { createAlert, listAlerts, deleteAlert, checkAlerts, chatBody, AlertError, ALERT_LIMITS } from "./alerts.js";
import { XFLOP, tokenStatsSafe } from "./token.js";
import { syncSwaps, swapCandles, burnPriceEth, ethUsdOnChain } from "./swaps.js";
import { MODELS, MODEL_BY_ID, QUANT, requiredGb, fit } from "./fit.js";
import { answer as siroFit, secretMatches } from "./fitpaid.js";
import { pushOracle, pushFixings, oracleGas, gasRunway, DEVIATION, HEARTBEAT } from "./oracle.js";
import { readSupplyLive, supplyFor, saveSupply, DEAD } from "./supply.js";
import { createNonce, verifyAndIssue, keyFrom, accountFor, LIMITS, HOLDER_MIN, TIERS, nextTier, PARTNERS } from "./access.js";
import { countQasm, QASM_MAX } from "../web/qasm.js";
import { fetchBraket, analogSystems, quantumTable, diffBraket, appendLog, REFRESH_MS, budgetTable, sameMachine, withMitigation, cleanTable, cleanNeed, cleanCross, fitQubits, retiredSystems, FIDELITY, FIDELITY_CHECKED, quantumHistory, reserveTable, hoursTable } from "./quantum.js";
import { ask, brief, examples, takeQuota, cleanQuestion, ASK_LIMITS, DEFAULT_MODEL } from "./ask.js";
import { chargeExact } from "./x402exact.js";
import { baskets, basketRows, customBasket } from "./baskets.js";
import { providersView, providerSeries } from "./providers.js";
import { stats } from "./numbers.js";
import { badgeSvg, badgeGpu, quotedPrice } from "./badge.js";
import { report, reportPeriod } from "./report.js";
import { settlement, settlementTime, WINDOWS } from "./settlement.js";
import { history as runHistory } from "./uptime.js";
import { seriesMoves, candleSourceChanges } from "./moves.js";
import { priceCheck, priceReach, priceRoute, findGpuId } from "./check.js";
import { volatility } from "./volatility.js";
import { dailyPost } from "./channel.js";
import { buildCloud, fetchList, MAX_AGE as CLOUD_MAX_AGE } from "./cloud.js";
import { count as countHit } from "./usage.js";
import { tracking, failuresIn } from "./tracking.js";
import { burnSummary, paymentRequired, paymentRequiredResponse, parsePayment, charge, refund, paymentResponse, PaymentError, PRICE_MICRO, PAY_TO, NETWORK, USDG, XFLOP_TOKEN, XFLOP_DISCOUNT, usd } from "./x402.js";

const ORACLE_CRON = "2-59/5 * * * *"; // must match wrangler.toml
const CHAIN_CRON = "4-59/5 * * * *"; // $XFLOP swaps + supply, own invocation (subrequest limit)
const TOKEN_TF = { "5m": 300_000, "15m": 900_000, "1h": 3_600_000, "4h": 14_400_000, "1d": 86_400_000 };

const DAY = 86_400_000;
const RANGES = { "24h": [DAY, 0], "7d": [7 * DAY, 3_600_000], "30d": [30 * DAY, 4 * 3_600_000], "90d": [90 * DAY, 12 * 3_600_000] };
const RETENTION = 400 * DAY;
/** The status page and the operator warning call the oracle's gas low below this many days of runway. */
const GAS_WARN_DAYS = 2;

const CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, POST, DELETE, OPTIONS", "access-control-allow-headers": "x-api-key, authorization, content-type, payment-signature, x-payment", "access-control-expose-headers": "payment-required, payment-response" };

/** @param {unknown} body @param {number} [status] @param {number} [maxAge] */
function json(body, status = 200, maxAge = 30) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": `public, max-age=${maxAge}`, ...CORS },
  });
}

/**
 * Method v2: smooth a fresh run with the last hour of stored raw provider medians.
 * Method v4: the query reaches back 25 hours, so a provider with no data can keep its last price for 24 (see smooth()).
 * Points stored before v2 have no raw_provider; their by_provider was the raw median then.
 * @param {D1Database} db @param {Awaited<ReturnType<typeof collect>>} run
 */
export async function smoothRun(db, run) {
  const { results } = await db.prepare("SELECT gpu, ts, by_provider, raw_provider FROM points WHERE ts > ?").bind(run.at - SMOOTH_MS - HOLD_MS).all();
  const history = (results ?? []).map((r) => ({ gpu: r.gpu, ts: r.ts, raw: JSON.parse(r.raw_provider || r.by_provider) }));
  return { ...run, rows: smooth(run.rows, history, run.at, HOLD_MS) };
}

/** Store one collection run. @param {D1Database} db @param {Awaited<ReturnType<typeof collect>>} run */
export async function store(db, run) {
  const stmts = [
    db.prepare("INSERT OR REPLACE INTO runs (ts, method, providers) VALUES (?, ?, ?)").bind(run.at, METHOD_VERSION, JSON.stringify(run.providers)),
    ...run.rows.map((r) =>
      db.prepare("INSERT OR REPLACE INTO points (gpu, ts, idx, min, max, providers, offers, available, by_provider, raw_provider, held, supply) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .bind(r.gpu, run.at, r.index, r.min, r.max, r.providers, r.offers, r.available ?? null, JSON.stringify(r.byProvider), JSON.stringify(r.rawByProvider ?? r.byProvider),
          r.held?.length ? JSON.stringify(Object.fromEntries(r.held.map((h) => [h.provider, h.since]))) : null, r.supply ? JSON.stringify(r.supply) : null),
    ),
    // Hourly average of every GPU for the running hour, recomputed from its runs: baskets read this table instead of every point.
    db.prepare("INSERT OR REPLACE INTO hourly (gpu, t, v, n) SELECT gpu, ?1, AVG(idx), COUNT(*) FROM points WHERE ts >= ?1 AND ts < ?2 GROUP BY gpu").bind(Math.floor(run.at / HOUR) * HOUR, Math.floor(run.at / HOUR) * HOUR + HOUR),
    db.prepare("DELETE FROM points WHERE ts < ?").bind(run.at - RETENTION),
    db.prepare("DELETE FROM runs WHERE ts < ?").bind(run.at - RETENTION),
  ];
  await db.batch(stmts);
}

/** Sorted provider ids of a stored by_provider JSON, e.g. "akash,lium". */
export function sourceKey(byProviderJson) {
  try { return Object.keys(JSON.parse(byProviderJson || "{}")).sort().join(","); } catch { return ""; }
}

/** @param {D1Database} db */
async function latestIndex(db) {
  const run = await db.prepare("SELECT ts, method, providers FROM runs WHERE ts = (SELECT MAX(ts) FROM points)").first();
  if (!run) return null;
  const { results: rows } = await db.prepare("SELECT * FROM points WHERE ts = ?").bind(run.ts).all();
  const prev = await db.prepare("SELECT MAX(ts) AS ts FROM points WHERE ts <= ?").bind(run.ts - DAY).first();
  /** @type {Record<string, {idx:number, src:string}>} */
  const ago = {};
  if (prev?.ts) {
    const { results } = await db.prepare("SELECT gpu, idx, by_provider FROM points WHERE ts = ?").bind(prev.ts).all();
    for (const r of results) ago[r.gpu] = { idx: r.idx, src: sourceKey(r.by_provider) };
  }
  const order = GPUS.map((g) => g.id);
  return {
    updatedAt: new Date(run.ts).toISOString(),
    method: run.method,
    headline: HEADLINE,
    providers: JSON.parse(run.providers),
    gpus: rows
      .map((r) => ({
        gpu: r.gpu, label: GPU_BY_ID[r.gpu]?.label ?? r.gpu, vram: GPU_BY_ID[r.gpu]?.vram, tier: GPU_BY_ID[r.gpu]?.tier,
        // is this price written to the oracle contracts too, or only published here
        oracle: onOracle(r.gpu),
        index: r.idx, min: r.min, max: r.max, providers: r.providers, offers: r.offers,
        available: r.available ?? null,
        // GPUs listed and free at each provider in this run; free is null where a provider does not report it
        supply: r.supply ? JSON.parse(r.supply) : null,
        byProvider: JSON.parse(r.by_provider),
        rawByProvider: JSON.parse(r.raw_provider || r.by_provider),
        // method v3: providers priced this run but left out of the index for sitting far from all the others
        excluded: Object.keys(JSON.parse(r.raw_provider || "{}")).filter((p) => !(p in JSON.parse(r.by_provider))),
        // method v4: providers with no data for over an hour whose last price is still in the median, and since when
        held: Object.entries(JSON.parse(r.held || "{}")).map(([provider, since]) => ({ provider, price: JSON.parse(r.by_provider)[provider], since: new Date(Number(since)).toISOString() })),
        // Only compare like with like: if a source joined or dropped out, the move is the method, not the market.
        change24h: ago[r.gpu] && ago[r.gpu].src === sourceKey(r.by_provider) ? Math.round(((r.idx - ago[r.gpu].idx) / ago[r.gpu].idx) * 1e4) / 100 : null,
        sourcesChanged24h: !!ago[r.gpu] && ago[r.gpu].src !== sourceKey(r.by_provider),
      }))
      .sort((a, b) => order.indexOf(a.gpu) - order.indexOf(b.gpu)),
  };
}

const HOUR = 3_600_000;
/** interval -> [bucket ms, lookback ms] */
const INTERVALS = { "5m": [300_000, DAY], "1h": [HOUR, 7 * DAY], "4h": [4 * HOUR, 30 * DAY], "1d": [DAY, 180 * DAY] };

/**
 * Aggregate time-ordered [ts, price] points into OHLC candles.
 * @param {[number, number][]} points  sorted by ts
 * @param {number} step bucket size in ms
 * @returns {[number, number, number, number, number, number][]} [t, open, high, low, close, samples]
 */
export function toCandles(points, step) {
  const out = [];
  for (const [ts, v] of points) {
    const t = Math.floor(ts / step) * step;
    const last = out[out.length - 1];
    if (last && last[0] === t) { last[2] = Math.max(last[2], v); last[3] = Math.min(last[3], v); last[4] = v; last[5]++; }
    else out.push([t, v, v, v, v, 1]);
  }
  return out.map((c) => [c[0], ...c.slice(1, 5).map((x) => Math.round(x * 1e4) / 1e4), c[5]]);
}

/** @param {D1Database} db @param {string} gpu @param {string} range */
async function history(db, gpu, range) {
  const [span, bucket] = RANGES[range];
  const since = Date.now() - span;
  // One read of the runs in range: the same rows the bucketed average needs, plus which marketplaces were in each run.
  const { results } = await db.prepare("SELECT ts, idx, by_provider FROM points WHERE gpu = ? AND ts >= ? ORDER BY ts").bind(gpu, since).all();
  const lastRun = await db.prepare("SELECT providers FROM runs ORDER BY ts DESC LIMIT 1").all();
  const names = {};
  try { for (const p of JSON.parse(lastRun?.results?.[0]?.providers || "[]")) names[p.id] = p.name; } catch { /* ids are shown instead */ }
  const rows = results.map((r) => { let by = {}; try { by = JSON.parse(r.by_provider || "{}"); } catch { /* no sources known for this run */ } return { ts: r.ts, idx: r.idx, by }; });
  return { points: bucketPoints(rows.map((r) => [r.ts, r.idx]), bucket), moves: seriesMoves(rows, names) };
}

/** Average time-ordered [ts, v] points into buckets of `bucket` ms (0 = keep every point). */
export function bucketPoints(points, bucket) {
  const r4 = (v) => Math.round(v * 1e4) / 1e4;
  if (!bucket) return points.map(([t, v]) => [t, r4(v)]);
  const out = [];
  for (const [ts, v] of points) {
    const t = Math.floor(ts / bucket) * bucket, last = out[out.length - 1];
    if (last && last[0] === t) { last[1] += v; last[2]++; } else out.push([t, v, 1]);
  }
  return out.map(([t, sum, n]) => [t, r4(sum / n)]);
}

/**
 * Health of every moving part, for the status page: index runs and each provider over 24h, oracle, swap log, supply.
 * @param {any} env
 */
async function status(env) {
  const now = Date.now(), db = env.DB;
  const { results: runs } = await db.prepare("SELECT ts, providers FROM runs WHERE ts >= ? ORDER BY ts DESC").bind(now - DAY).all();
  /** @type {Record<string, {id:string, name:string, ok:number, total:number, last:any}>} */
  const prov = {};
  for (const r of runs) {
    let list = [];
    try { list = JSON.parse(String(r.providers)); } catch {}
    for (const x of list) {
      const p = (prov[x.id] ??= { id: x.id, name: x.name, ok: 0, total: 0, last: null });
      p.total++; if (x.ok) p.ok++;
      if (!p.last) p.last = { ok: x.ok, observations: x.observations, error: x.error ?? null, at: Number(r.ts) };
    }
  }
  const kv = async (k) => { const row = await db.prepare("SELECT v, ts FROM kv WHERE k = ?").bind(k).first().catch(() => null); return row ? { ...JSON.parse(String(row.v)), at: Number(row.ts) } : null; };
  const [oracleRun, oraclePush, supply, swapSync, gas, swaps] = await Promise.all([kv("oracle"), kv("oracle_push"), kv("supply"), kv("swaps"), kv("oracle_gas"),
    db.prepare("SELECT MAX(ts) AS last, COUNT(*) AS n FROM token_swaps").first().catch(() => null)]);
  const lastRun = runs.length ? Number(runs[0].ts) : null;
  const indexOk = lastRun !== null && now - lastRun < 15 * 60_000;
  const oracleOk = !env.ORACLE_ADDRESS || (oraclePush !== null && now - oraclePush.at < 2 * 3_600_000);
  return {
    now, ok: indexOk && oracleOk,
    index: { ok: indexOk, lastRun, runs24h: runs.length, expected24h: 288 },
    providers: Object.values(prov).map((p) => ({ id: p.id, name: p.name, uptime24h: p.total ? Math.round((p.ok / p.total) * 1000) / 10 : null, last: p.last })),
    oracle: { ok: oracleOk, address: env.ORACLE_ADDRESS || null, lastRun: oracleRun, lastPush: oraclePush ? { tx: oraclePush.tx, at: oraclePush.at } : null,
      gas: gas ? { address: gas.address, eth: Math.round(gas.eth * 1e6) / 1e6, perDay: gas.perDay, daysLeft: gas.daysLeft, low: gas.daysLeft != null && gas.daysLeft < GAS_WARN_DAYS, at: gas.at } : null },
    swaps: { ok: !!swapSync?.ok && now - swapSync.at < 20 * 60_000, lastSync: swapSync, lastTrade: swaps?.last ?? null, trades: swaps?.n ?? 0 },
    supply: supply ? { circulating: supply.circulating, at: supply.at } : null,
  };
}

/** @param {Request} request @param {{DB: D1Database, ASSETS?: Fetcher}} env @param {typeof fetch} [fetchFn] upstream fetch (injectable for tests) */
export async function handle(request, env, fetchFn = fetch) {
  const url = new URL(request.url);
  const p = url.pathname.replace(/\/+$/, "") || "/";
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });

  if (p.startsWith("/v1/") || p === "/health") {
    try {
      // Wallet sign-in (POST allowed only here).
      if (p === "/v1/auth/nonce") {
        try { return json(await createNonce(env.DB, url.searchParams.get("address") || ""), 200, 0); }
        catch { return json({ error: "address must be a 0x wallet address" }, 400, 0); }
      }
      if (p === "/v1/auth/verify") {
        if (request.method !== "POST") return json({ error: "use POST" }, 405, 0);
        const body = await request.json().catch(() => ({}));
        const r = await verifyAndIssue(env.DB, fetchFn, body.message, body.signature);
        return r.status === 200 ? json({ key: r.key, account: r.account }, 200, 0) : json({ error: r.error }, r.status, 0);
      }
      const alertsPath = p === "/v1/alerts" || p.startsWith("/v1/alerts/");
      if (request.method !== "GET" && !((p === "/v1/ask" || p === "/v1/ask/paid") && request.method === "POST") && !(alertsPath && ["POST", "DELETE"].includes(request.method)) && !((p === "/v1/quantum/circuit" || p === "/v1/siro/fit") && request.method === "POST")) return json({ error: "method not allowed" }, 405);

      // Detailed model fit, sold per call on siroagent.com: Siro takes the payment and proves itself with a shared secret.
      // Its paid calls all come from one place, so they skip the per-IP limit; everyone else meets it below.
      const fromSiro = p === "/v1/siro/fit" && (await secretMatches(request.headers.get("x-siro-secret"), env.SIRO_SECRET));

      // Access tiers and rate limits.
      const key = keyFrom(request, url);
      const acc = key ? await accountFor(env.DB, fetchFn, key) : null;
      if (key && !acc) return json({ error: "unknown API key, sign in again at https://flopx.xyz/account" }, 401, 0);
      if (p === "/v1/account") {
        if (!acc) return json({ error: "send your API key in the x-api-key header" }, 401, 0);
        return json({ ...acc, limitPerMinute: LIMITS[acc.tier], askPerDay: ASK_LIMITS[acc.tier], alerts: ALERT_LIMITS[acc.tier] ?? ALERT_LIMITS.free, holderMin: HOLDER_MIN, next: acc.balance == null ? null : nextTier(acc.balance) }, 200, 0);
      }
      if (p === "/v1/tiers") return json({ token: XFLOP_TOKEN, note: "Holding is enough: the balance is read from the token contract at sign-in and every 6 hours. No staking, no lock.", tiers: tierTable(),
        partners: PARTNERS.filter((x) => x.token).map((x) => ({ partner: x.id, name: x.name, symbol: x.symbol, token: x.token, min: x.min, tier: x.tier, url: x.url })),
        partnersNote: "A wallet holding min of a partner token on Robinhood Chain gets that tier here. The higher of the two tiers counts; they do not add up." }, 200, 300);
      const tier = acc ? acc.tier : "anon";
      // The site's own pages are not limited (same-origin browser requests).
      const sameOrigin = request.headers.get("sec-fetch-site") === "same-origin";
      const RL = { free: env.RL_FREE, supporter: env.RL_SUPPORTER, holder: env.RL_HOLDER, pro: env.RL_PRO };
      const rl = acc ? (RL[tier] ?? env.RL_FREE) : sameOrigin || fromSiro ? null : env.RL_ANON;
      if (rl) {
        const id = acc ? acc.address : request.headers.get("cf-connecting-ip") || "unknown";
        const { success } = await rl.limit({ key: id });
        if (!success) {
          const r = json({ error: `rate limit: ${LIMITS[tier]} requests per minute for tier ${tier}. Hold XFLOP for more (100k: ${LIMITS.supporter}, 1M: ${LIMITS.holder}, 5M: ${LIMITS.pro}): https://flopx.xyz/account` }, 429, 0);
          r.headers.set("retry-after", "60");
          return r;
        }
      }
      if (p === "/health") return json({ ok: true }, 200, 0);
      if (p === "/v1/siro/fit") {
        if (request.method !== "POST") return json({ error: "use POST" }, 405, 0);
        const r = await siroFit(request, env.DB, latestIndex, fromSiro);
        return json(r.body, r.status, 0);
      }
      if (alertsPath) {
        if (!acc) return json({ error: "price alerts need an API key in the x-api-key header: https://flopx.xyz/account" }, 401, 0);
        const id = p.slice("/v1/alerts/".length);
        if (p === "/v1/alerts" && request.method === "GET") return json({ alerts: await listAlerts(env.DB, acc.address), limit: ALERT_LIMITS[acc.tier] ?? ALERT_LIMITS.free }, 200, 0);
        if (p === "/v1/alerts" && request.method === "POST") {
          try { return json(await createAlert(env.DB, acc, await request.json().catch(() => ({}))), 201, 0); }
          catch (e) { if (e instanceof AlertError) return json({ error: e.message }, 400, 0); throw e; }
        }
        if (id && request.method === "DELETE") return (await deleteAlert(env.DB, acc.address, id)) ? json({ deleted: id }, 200, 0) : json({ error: "no such alert" }, 404, 0);
        return json({ error: "use GET or POST /v1/alerts, DELETE /v1/alerts/{id}" }, 405, 0);
      }
      if (p === "/v1/ask" || p === "/v1/ask/paid") {
        const enabled = !!env.DEEPSEEK_API_KEY;
        const paidOnly = p === "/v1/ask/paid";
        const askPay = paidOnly ? parsePayment(request.headers.get("payment-signature") || request.headers.get("x-payment")) : null;
        if (paidOnly && !askPay) {
          const eth = await ethUsdNow(env.DB, fetchFn);
          return paymentRequiredResponse(paymentRequired(url.origin + p, eth, { payTo: env.X402_PAY_TO || PAY_TO, exact: !!env.X402_RELAYER_KEY, xflopUsd: await xflopBurnUsd(env.DB, () => eth),
            error: `payment required: ${usd(PRICE_MICRO)} USD per answer. This route has no free answers; POST /v1/ask has a free daily limit.` }), CORS);
        }
        if (request.method === "GET") return json({ enabled, model: env.DEEPSEEK_MODEL || DEFAULT_MODEL, limitsPerDay: ASK_LIMITS, usage: "POST {\"question\": \"...\"}",
          x402: { priceUsd: usd(PRICE_MICRO), network: NETWORK, payTo: env.X402_PAY_TO || PAY_TO, assets: { USDG, ETH: "native", XFLOP: XFLOP_TOKEN }, burnTo: DEAD, schemes: env.X402_RELAYER_KEY ? ["exact", "flopx-transfer"] : ["flopx-transfer"], docs: "https://flopx.xyz/docs#x402" } }, 200, 60);
        if (!enabled) return json({ error: "Ask FLOPX is not switched on yet" }, 503, 0);
        const body = await request.json().catch(() => ({}));
        const question = cleanQuestion(body.question);
        if (question.length < 3) return json({ error: "send {\"question\": \"...\"} (3 to 500 characters)" }, 400, 0);
        const qid = acc ? acc.address : "ip:" + (request.headers.get("cf-connecting-ip") || "unknown");
        const remaining = paidOnly ? -1 : await takeQuota(env.DB, qid, ASK_LIMITS[tier]);
        // Over the free daily limit: answer only with an x402 payment (HTTP 402 tells the agent how to pay).
        let paid = null;
        if (remaining < 0) {
          const payTo = env.X402_PAY_TO || PAY_TO;
          const ethUsd = () => ethUsdNow(env.DB, fetchFn);
          const xflopUsd = () => xflopBurnUsd(env.DB, ethUsd);
          const limitMsg = paidOnly ? `payment required: ${usd(PRICE_MICRO)} USD per answer` : `daily free limit reached: ${ASK_LIMITS[tier]} questions a day for tier ${tier}. Pay $${usd(PRICE_MICRO)} per answer with x402, or hold XFLOP for more a day (100k: ${ASK_LIMITS.supporter}, 1M: ${ASK_LIMITS.holder}, 5M: ${ASK_LIMITS.pro}).`;
          const pay = parsePayment(request.headers.get("payment-signature") || request.headers.get("x-payment"));
          const exact = !!env.X402_RELAYER_KEY;
          if (!pay) return paymentRequiredResponse(paymentRequired(url.origin + p, await ethUsd(), { payTo, error: limitMsg, exact, xflopUsd: await xflopUsd() }), CORS);
          try {
            if (pay.kind === "exact") {
              if (!exact) throw new PaymentError("the exact scheme is not enabled here; use flopx-transfer (see howToPay)");
              paid = await chargeExact(env.DB, fetchFn, pay, { relayerKey: env.X402_RELAYER_KEY, payTo });
            } else paid = { ...(await charge(env.DB, fetchFn, pay, ethUsd, { payTo, xflopUsdFn: xflopUsd })), tx: pay.txHash };
          }
          catch (e) {
            if (!(e instanceof PaymentError)) { console.warn(`x402 charge failed: ${e.message}`); return json({ error: "could not check the payment on-chain, retry in a minute" }, 502, 0); }
            return paymentRequiredResponse(paymentRequired(url.origin + p, await ethUsd(), { payTo, error: e.message, balanceMicro: e.balanceMicro, exact, xflopUsd: await xflopUsd() }), CORS);
          }
        }
        const idx = await latestIndex(env.DB);
        if (!idx) { if (paid) await refund(env.DB, paid.payer).catch(() => {}); return json({ error: "no data yet" }, 503, 0); }
        const qrow = await env.DB.prepare("SELECT v FROM kv WHERE k = 'quantum'").first().catch(() => null);
        const quantum = quantumTable(qrow ? JSON.parse(String(qrow.v)) : null, idx.gpus.find((g) => g.gpu === "H100_SXM") ?? null);
        try {
          const r = await ask(fetchFn, { key: env.DEEPSEEK_API_KEY, model: env.DEEPSEEK_MODEL }, question, idx, quantum);
          const res = json({ question, ...r, tier, remainingToday: Math.max(0, remaining), model: env.DEEPSEEK_MODEL || DEFAULT_MODEL,
            ...(paid ? { paid: { priceUsd: usd(PRICE_MICRO), balanceUsd: usd(paid.balanceMicro), payer: paid.payer } } : {}) }, 200, 0);
          if (paid) res.headers.set("payment-response", paymentResponse(paid.payer, paid.tx, paid.balanceMicro));
          return res;
        } catch (e) {
          if (paid) await refund(env.DB, paid.payer).catch(() => {});
          console.warn(`ask failed: ${e.message}`);
          return json({ error: "the language model did not answer, try again in a minute" }, 502, 0);
        }
      }
      if (p === "/v1/token/burns") {
        // XFLOP burned as payment (sent to 0x…dEaD for a paid tool or AI answers), from our own payment log.
        const { results } = await env.DB.prepare("SELECT tx, payer, amount, usd_micro, block, at FROM x402_payments WHERE asset = 'XFLOP' ORDER BY at DESC LIMIT 5000").all().catch(() => ({ results: [] }));
        return json({ token: XFLOP_TOKEN, burnTo: DEAD, discount: XFLOP_DISCOUNT, ...burnSummary(results),
          explorer: "https://robinhoodchain.blockscout.com/tx/",
          how: "Pay for a FLOPX paid tool or AI answer by sending XFLOP to the dead address. See https://flopx.xyz/docs#x402" }, 200, 60);
      }
      // Paid tools (x402, any asset; 25% off when paid by burning XFLOP).
      if (p === "/v1/paid") return json({ note: `Pay per use with x402 on Robinhood Chain. Burning XFLOP is ${XFLOP_DISCOUNT * 100}% cheaper than USDG or ETH. Credit left over stays on the paying wallet.`,
        tools: PAID.map((t) => ({ ...t, priceUsd: usd(t.micro), priceUsdInXflop: usd(t.micro * (1 - XFLOP_DISCOUNT)), micro: undefined })), xflopDiscount: XFLOP_DISCOUNT, burnTo: DEAD, docs: "https://flopx.xyz/docs#paid" }, 200, 300);
      if (p === "/v1/export") {
        if (bareUnpaid(request, url)) return (await gate(request, env, url, fetchFn, bareTool("export-gpu", "Add ?gpu=H100_SXM (an id from /v1/gpus) before you pay; ?gpu=all has its own price"))).response;
        const id = String(url.searchParams.get("gpu") || "").toUpperCase(), all = id === "ALL";
        if (!all && !GPU_BY_ID[id]) return json({ error: "send ?gpu=<id from /v1/gpus> or ?gpu=all" }, 400, 0);
        const preview = url.searchParams.has("preview");
        // format=json: the same CSV inside a JSON object, for callers that only take JSON. Kept under 1 MB,
        // so for every GPU at once it covers the last 30 days and not 90.
        // format=lines: the same JSON with the rows as an array of strings (lines) and no header line, for gateways that refuse one long text field.
        const fmt = url.searchParams.get("format");
        if (fmt != null && !["json", "lines", "csv"].includes(fmt)) return json({ error: "format is csv (default), json or lines" }, 400, 0);
        const asJson = fmt === "json" || fmt === "lines";
        const tool = PAID.find((t) => t.id === (all ? "export-all" : "export-gpu"));
        const maxDays = all && !asJson ? 90 : 30, dq = url.searchParams.get("days");
        if (dq != null && !(/^\d{1,2}$/.test(dq) && Number(dq) >= 1 && Number(dq) <= maxDays)) return json({ error: `send days as a whole number from 1 to ${maxDays}, or leave it out for ${maxDays}` }, 400, 0);
        let paid = null;
        if (!preview) { const g = await gate(request, env, url, fetchFn, tool); if (g.response) return g.response; paid = g.paid; }
        try {
          let days = dq != null ? Number(dq) : maxDays;
          const since = Date.now() - days * DAY;
          const { results } = all
            ? await env.DB.prepare(`SELECT gpu, (ts / ${HOUR}) * ${HOUR} AS ts, AVG(idx) AS idx, MIN(min) AS min, MAX(max) AS max, AVG(providers) AS providers, AVG(offers) AS offers, AVG(available) AS available FROM points WHERE ts >= ? GROUP BY gpu, (ts / ${HOUR}) ORDER BY ts, gpu${preview ? " LIMIT 12" : ""}`).bind(since).all()
            : await env.DB.prepare(`SELECT gpu, ts, idx, min, max, providers, offers, available FROM points WHERE gpu = ? AND ts >= ? ORDER BY ts${preview ? " LIMIT 12" : ""}`).bind(id, since).all();
          const n = (x, d = 4) => (x == null ? "" : String(Math.round(Number(x) * 10 ** d) / 10 ** d));
          let lines = (results ?? []).map((r) => [new Date(Number(r.ts)).toISOString(), r.gpu, n(r.idx), n(r.min), n(r.max), n(r.providers, 1), n(r.offers, 0), n(r.available, 0)].join(","));
          // A JSON answer stays under EXPORT_JSON_CAP whatever the catalog grows to: when the rows would pass it,
          // the oldest are left out, never the newest, and `days` is lowered to the days the answer really covers.
          if (asJson) {
            let size = lines.reduce((s, l) => s + l.length + 4, 0), cut = 0; // 4: quotes, comma and a spare byte per row
            while (size > EXPORT_JSON_CAP && cut < lines.length) size -= lines[cut++].length + 4;
            if (cut) { lines = lines.slice(cut); days = Math.max(1, Math.min(days, Math.ceil((Date.now() - Number(results[cut].ts)) / DAY))); }
          }
          const csv = "time_utc,gpu,usd_per_gpu_hour,min,max,providers,offers,rentable_now\n" + lines.join("\n") + "\n";
          if (asJson) {
            const out = json({ gpu: all ? "all" : id, days, step: all ? "1h" : "5m", preview, rows: lines.length, columns: ["time_utc", "gpu", "usd_per_gpu_hour", "min", "max", "providers", "offers", "rentable_now"], ...(fmt === "lines" ? { lines } : { csv }) }, 200, 0);
            if (paid) out.headers.set("payment-response", paymentResponse(paid.payer, paid.tx, paid.balanceMicro));
            return out;
          }
          const res = new Response(csv, { headers: { "content-type": "text/csv; charset=utf-8", "cache-control": "no-store", "content-disposition": `attachment; filename="flopx-${all ? "all-hourly-" + days + "d" : id + "-" + days + "d"}${preview ? "-preview" : ""}.csv"`, ...CORS } });
          if (paid) res.headers.set("payment-response", paymentResponse(paid.payer, paid.tx, paid.balanceMicro));
          return res;
        } catch (e) {
          if (paid) await refund(env.DB, paid.payer, Date.now(), tool.micro).catch(() => {});
          console.warn(`export failed: ${e.message}`);
          return json({ error: "export failed, you were not charged; retry in a minute" }, 502, 0);
        }
      }
      if (p === "/v1/baskets/custom") {
        if (bareUnpaid(request, url)) return (await gate(request, env, url, fetchFn, bareTool("custom-basket", "Add ?gpus=H100_SXM,H200 (2 to 12 ids from /v1/gpus) before you pay"))).response;
        const gpus = [...new Set(String(url.searchParams.get("gpus") || "").toUpperCase().split(",").map((x) => x.trim()).filter(Boolean))];
        if (gpus.length < 2 || gpus.length > 12 || gpus.some((g) => !GPU_BY_ID[g])) return json({ error: "send ?gpus=H100_SXM,H200,... : 2 to 12 GPU ids from /v1/gpus" }, 400, 0);
        const tool = PAID.find((t) => t.id === "custom-basket");
        const g = await gate(request, env, url, fetchFn, tool); if (g.response) return g.response;
        try {
          const res = json({ ...(await customBasket(env.DB, gpus, String(url.searchParams.get("name") || "Custom").slice(0, 40))), paid: { priceUsd: usd(tool.micro), balanceUsd: usd(g.paid.balanceMicro), payer: g.paid.payer } }, 200, 0);
          res.headers.set("payment-response", paymentResponse(g.paid.payer, g.paid.tx, g.paid.balanceMicro));
          return res;
        } catch (e) {
          await refund(env.DB, g.paid.payer, Date.now(), tool.micro).catch(() => {});
          console.warn(`custom basket failed: ${e.message}`);
          return json({ error: "could not build the basket, you were not charged; retry in a minute" }, 502, 0);
        }
      }
      if (p === "/v1/x402/balance") {
        const a = String(url.searchParams.get("address") || "").toLowerCase();
        if (!/^0x[0-9a-f]{40}$/.test(a)) return json({ error: "send ?address=0x..." }, 400, 0);
        const b = await env.DB.prepare("SELECT usd_micro, spent_micro FROM x402_balance WHERE payer = ?").bind(a).first().catch(() => null);
        return json({ address: a, balanceUsd: usd(Number(b?.usd_micro ?? 0)), spentUsd: usd(Number(b?.spent_micro ?? 0)), priceUsd: usd(PRICE_MICRO), answersLeft: Math.floor(Number(b?.usd_micro ?? 0) / PRICE_MICRO) }, 200, 0);
      }
      if (p === "/v1/ask/examples") {
        const row = await env.DB.prepare("SELECT v FROM kv WHERE k = 'ask_examples'").first().catch(() => null);
        return row ? json(JSON.parse(String(row.v)), 200, 300) : json({ error: "no examples yet" }, 404, 60);
      }
      if (p === "/v1/brief") {
        const row = await env.DB.prepare("SELECT v FROM kv WHERE k = 'brief'").first().catch(() => null);
        return row ? json(JSON.parse(String(row.v)), 200, 300) : json({ error: "no brief yet" }, 404, 60);
      }
      if (p === "/v1/report") {
        const period = reportPeriod(url.searchParams.get("to"), url.searchParams.get("days"));
        if (!period) return json({ error: "to is a day, e.g. 2026-12-06 (the report ends at 00:00 UTC of it); days is 1 to 30, default 7" }, 400, 0);
        return json(await report(env.DB, period), 200, 3600);
      }
      if (p === "/v1/settlement") {
        const id = String(url.searchParams.get("gpu") || "").toUpperCase(), window = url.searchParams.get("window") || "run";
        const at = settlementTime(url.searchParams.get("at"));
        if (!GPU_BY_ID[id]) return json({ error: "send ?gpu=<id from /v1/gpus>&at=2026-12-05T12:00Z" }, 400, 0);
        if (at == null) return json({ error: "at is a past moment in UTC, e.g. 2026-12-05T12:00Z or 2026-12-05, or unix ms" }, 400, 0);
        if (!(window in WINDOWS)) return json({ error: "window is run (default), 1h or 24h" }, 400, 0);
        const s = await settlement(env.DB, id, at, window);
        if (!s) return json({ error: "no index run for this GPU at that time" }, 404, 60);
        // Once every run is under an on-chain root the answer can no longer change.
        return json(s, 200, s.proof.status === "anchored" ? 86400 : 60);
      }
      if (p === "/v1/stats") return json(await stats(env.DB), 200, 300);
      if (p === "/v1/providers") {
        const idx = await latestIndex(env.DB);
        return idx ? json(providersView(idx), 200, 60) : json({ error: "no data yet" }, 503, 0);
      }
      if (p === "/v1/providers/history") {
        const id = String(url.searchParams.get("gpu") || "").toUpperCase(), range = url.searchParams.get("range") || "24h";
        if (!GPU_BY_ID[id]) return json({ error: "send ?gpu=<id from /v1/gpus>" }, 400, 0);
        if (!["24h", "7d", "30d"].includes(range)) return json({ error: "range is 24h, 7d or 30d" }, 400, 0);
        const span = { "24h": DAY, "7d": 7 * DAY, "30d": 30 * DAY }[range], bucket = range === "24h" ? 0 : HOUR;
        const { results } = await env.DB.prepare("SELECT ts AS t, idx, by_provider FROM points WHERE gpu = ? AND ts >= ? ORDER BY ts").bind(id, Date.now() - span).all();
        return json({ gpu: id, label: GPU_BY_ID[id].label, range, step: bucket ? "1h" : "5m", ...providerSeries(results ?? [], bucket) }, 200, 300);
      }
      if (p === "/v1/baskets") return json(await baskets(env.DB), 200, 300);
      if (p === "/v1/gpus") return json({ gpus: GPUS.map((g) => ({ ...g, oracle: onOracle(g.id) })), headline: HEADLINE }, 200, 3600);
      if (p === "/v1/check") {
        // Where a quoted price sits among the offers of the latest run. One row of raw_runs, plus the current index.
        const gpu = findGpuId(url.searchParams.get("gpu")), price = Number(url.searchParams.get("price"));
        if (!gpu) return json({ error: "unknown gpu", gpus: GPUS.map((g) => g.id) }, 404);
        if (!(price > 0) || price > 10_000) return json({ error: "price must be USD per GPU-hour, above 0" }, 400, 0);
        const cq = url.searchParams.get("count");
        if (cq != null && !(/^\d{1,5}$/.test(cq) && Number(cq) >= 1 && Number(cq) <= 10_000)) return json({ error: "count must be a whole number of GPUs from 1 to 10000" }, 400, 0);
        const data = await latestIndex(env.DB);
        const row = data?.gpus.find((g) => g.gpu === gpu);
        if (!row) return json({ error: "no data for this gpu yet" }, 503, 0);
        const raw = await env.DB.prepare("SELECT ts, data FROM raw_runs ORDER BY ts DESC LIMIT 1").first();
        let obs = [];
        try { obs = JSON.parse(String(raw?.data || "{}")).observations ?? []; } catch { /* no raw run kept: answered as no offers */ }
        const names = Object.fromEntries((data.providers ?? []).map((x) => [x.id, x.name]));
        return json({ ...priceCheck(obs, row, price, names, cq ? Number(cq) : 0), updatedAt: raw?.ts ? new Date(Number(raw.ts)).toISOString() : data.updatedAt,
          note: "Shares are counted in GPUs listed, not in listings. With count, fill takes the cheapest listed GPUs first; a listed GPU may already be rented. On-demand asking prices on open marketplaces; spot, reserved and contract rates are not included." }, 200, 60);
      }
      if (p === "/v1/reach") {
        // The other way round from /v1/check: how much of the listed market a max price reaches.
        const gpu = findGpuId(url.searchParams.get("gpu")), mq = url.searchParams.get("max"), max = Number(mq);
        if (!gpu) return json({ error: "unknown gpu", gpus: GPUS.map((g) => g.id) }, 404);
        if (mq != null && (!(max > 0) || max > 10_000)) return json({ error: "max must be USD per GPU-hour, above 0" }, 400, 0);
        const data = await latestIndex(env.DB);
        const row = data?.gpus.find((g) => g.gpu === gpu);
        if (!row) return json({ error: "no data for this gpu yet" }, 503, 0);
        const raw = await env.DB.prepare("SELECT ts, data FROM raw_runs ORDER BY ts DESC LIMIT 1").first();
        let obs = [];
        try { obs = JSON.parse(String(raw?.data || "{}")).observations ?? []; } catch { /* no raw run kept: answered as no offers */ }
        return json({ ...priceReach(obs, row, mq != null ? max : 0), updatedAt: raw?.ts ? new Date(Number(raw.ts)).toISOString() : data.updatedAt,
          note: "A GPU is reached when it asks the max price or less. Shares are counted in GPUs listed, not in listings; a listed GPU may already be rented. On-demand asking prices on open marketplaces; spot, reserved and contract rates are not included. Not advice on what to pay." }, 200, 60);
      }
      if (p === "/v1/route") {
        // Which free GPUs to take, cheapest first, and which cheaper listings to pass over.
        const gpu = findGpuId(url.searchParams.get("gpu")), cq = url.searchParams.get("count"), mq = url.searchParams.get("max"), max = Number(mq);
        if (!gpu) return json({ error: "unknown gpu", gpus: GPUS.map((g) => g.id) }, 404);
        if (cq != null && !(/^\d{1,5}$/.test(cq) && Number(cq) >= 1 && Number(cq) <= 10_000)) return json({ error: "count must be a whole number of GPUs from 1 to 10000" }, 400, 0);
        if (mq != null && (!(max > 0) || max > 10_000)) return json({ error: "max must be USD per GPU-hour, above 0" }, 400, 0);
        const data = await latestIndex(env.DB);
        const row = data?.gpus.find((g) => g.gpu === gpu);
        if (!row) return json({ error: "no data for this gpu yet" }, 503, 0);
        const raw = await env.DB.prepare("SELECT ts, data FROM raw_runs ORDER BY ts DESC LIMIT 1").first();
        let obs = [];
        try { obs = JSON.parse(String(raw?.data || "{}")).observations ?? []; } catch { /* no raw run kept: answered as nothing free */ }
        const names = Object.fromEntries((data.providers ?? []).map((x) => [x.id, x.name]));
        return json({ ...priceRoute(obs, row, cq ? Number(cq) : 1, mq != null ? max : 0, names), updatedAt: raw?.ts ? new Date(Number(raw.ts)).toISOString() : data.updatedAt,
          note: "Free counts are what each marketplace reported in the latest run, about every 5 minutes: a GPU can be taken since. GPUs may sit in different machines and regions. typicalPrice marks a marketplace that publishes one typical price for the model, not a price per offer. FLOPX does not rent or reserve anything." }, 200, 60);
      }
      if (p === "/v1/index") {
        const data = await latestIndex(env.DB);
        return data ? json(data) : json({ error: "no data yet" }, 503, 0);
      }
      if (p === "/v1/volatility") return json(await volatility(env.DB, GPUS, Date.now(), Number(url.searchParams.get("days")) || 7), 200, 300);
      if (p === "/v1/status") return json(await status(env), 200, 30);
      if (p === "/v1/status/history") return json(await runHistory(env.DB, Date.now(), Number(url.searchParams.get("days")) || 30), 200, 300);
      if (p.startsWith("/v1/raw")) {
        const ts = Number(p.slice("/v1/raw/".length));
        if (p === "/v1/raw") {
          const from = Number(url.searchParams.get("from") || 0), to = Number(url.searchParams.get("to") || Date.now());
          const { results } = await env.DB.prepare("SELECT ts, hash FROM raw_runs WHERE ts >= ? AND ts <= ? ORDER BY ts LIMIT 300").bind(from, to).all();
          return json({ runs: (results ?? []).map((r) => [Number(r.ts), r.hash]) }, 200, 60);
        }
        if (!Number.isInteger(ts) || ts <= 0) return json({ error: "use /v1/raw/{ts} with a run time in unix ms" }, 400, 0);
        const r = await env.DB.prepare("SELECT hash, data FROM raw_runs WHERE ts = ?").bind(ts).first();
        if (!r) return json({ error: "no raw run at this time (kept 90 days)" }, 404, 0);
        return new Response(String(r.data), { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=86400, immutable", "x-flopx-sha256": String(r.hash), ...CORS } });
      }
      if (p === "/v1/anchors" || p.startsWith("/v1/anchors/")) {
        const root = p.slice("/v1/anchors/".length).toLowerCase().replace(/^0x/, "");
        const pub = (a) => ({ root: a.root, from: Number(a.from_ts), to: Number(a.to_ts), runs: Number(a.runs), tx: a.tx, at: new Date(Number(a.at)).toISOString(), explorer: "https://robinhoodchain.blockscout.com/tx/" + a.tx });
        if (p === "/v1/anchors") {
          const { results } = await env.DB.prepare("SELECT * FROM anchors ORDER BY to_ts DESC LIMIT ?").bind(Math.min(100, Number(url.searchParams.get("limit")) || 24)).all();
          return json({ oracle: env.ORACLE_ADDRESS || null, anchors: (results ?? []).map(pub) }, 200, 60);
        }
        const a = await env.DB.prepare("SELECT * FROM anchors WHERE root = ?").bind(root).first();
        if (!a) return json({ error: "no such anchor" }, 404, 0);
        const { results } = await env.DB.prepare("SELECT ts, hash FROM raw_runs WHERE ts >= ? AND ts <= ? ORDER BY ts").bind(a.from_ts, a.to_ts).all();
        return json({ ...pub(a), list: (results ?? []).map((r) => [Number(r.ts), r.hash]) }, 200, 300);
      }
      if (p === "/v1/tokens") {
        const idx = await latestIndex(env.DB);
        if (!idx) return json({ error: "no data yet" }, 503, 0);
        return json(tokenPrices(idx), 200, 60);
      }
      if (p === "/v1/cloud") {
        const idx = await latestIndex(env.DB);
        if (!idx) return json({ error: "no data yet" }, 503, 0);
        const row = await env.DB.prepare("SELECT v, ts FROM kv WHERE k = 'cloud'").first().catch(() => null);
        let list = row ? JSON.parse(String(row.v)) : null;
        if (!list || Date.now() - Number(row.ts) > CLOUD_MAX_AGE) {
          // List prices change a few times a year: read them at most twice a day, and keep the old ones if the read fails.
          const fresh = await fetchList(fetchFn).catch(() => null);
          if (fresh && Object.keys(fresh.sizes).length) {
            list = fresh;
            await env.DB.prepare("INSERT INTO kv (k, v, ts) VALUES ('cloud', ?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v, ts = excluded.ts").bind(JSON.stringify(fresh), fresh.at).run().catch(() => {});
          }
        }
        return json(buildCloud(idx, list), 200, 300);
      }
      if (p === "/v1/quality") {
        const idx = await latestIndex(env.DB);
        if (!idx) return json({ error: "no data yet" }, 503, 0);
        const since = Date.parse(idx.updatedAt) - DAY;
        const [{ results: points }, { results: runs }, snap] = await Promise.all([
          env.DB.prepare("SELECT gpu, ts, idx, providers, held FROM points WHERE ts > ? ORDER BY ts").bind(since).all(),
          env.DB.prepare("SELECT ts, providers FROM runs WHERE ts > ?").bind(since).all(),
          env.DB.prepare("SELECT v FROM kv WHERE k = 'quality'").first().catch(() => null),
        ]);
        return json(buildQuality(idx, points ?? [], runs ?? [], snap ? JSON.parse(String(snap.v)) : null), 200, 120);
      }
      if (p === "/v1/oracle/tracking") {
        const idx = await latestIndex(env.DB);
        if (!idx) return json({ error: "no data yet" }, 503, 0);
        const days = Number(url.searchParams.get("days")) || 1, now = Date.now();
        const t = await tracking(env.DB, idx.gpus.filter((g) => onOracle(g.gpu)).map((g) => ({ gpu: g.gpu, label: g.label })), now, days);
        const fails = await env.DB.prepare("SELECT v FROM kv WHERE k = 'oracle_fails'").first().catch(() => null);
        return json({ oracle: env.ORACLE_ADDRESS || null, ...t, failedAttempts: failuresIn(fails ? JSON.parse(String(fails.v)) : null, Date.parse(t.from), now) }, 200, 300);
      }
      if (p === "/v1/oracle") {
        const row = env.ORACLE_ADDRESS ? await env.DB.prepare("SELECT v FROM kv WHERE k = 'oracle'").first().catch(() => null) : null;
        const r2 = env.ORACLE_V2_ADDRESS ? await env.DB.prepare("SELECT v FROM kv WHERE k = 'oracle_v2'").first().catch(() => null) : null, s2 = r2 ? JSON.parse(String(r2.v)) : null;
        const v2 = env.ORACLE_V2_ADDRESS ? { v2: { address: env.ORACLE_V2_ADDRESS, what: "hourly fixings: the first run of each hour, written once and never changed", ok: s2?.ok ?? null, lastPush: s2?.tx ? { tx: s2.tx, at: s2.pushedAt } : null, lastHour: s2?.hour ? new Date(s2.hour * HOUR).toISOString() : null, source: "https://github.com/flopx-xyz/flopx/blob/main/contracts/FlopxOracleV2.sol" } } : {};
        return json({ chain: "Robinhood Chain", chainId: 4663, address: env.ORACLE_ADDRESS || null, live: !!(env.ORACLE_ADDRESS && env.ORACLE_KEY), lastRun: row ? JSON.parse(String(row.v)) : null, decimals: 6, deviation: DEVIATION, heartbeatSeconds: HEARTBEAT, source: "https://github.com/flopx-xyz/flopx/blob/main/contracts/FlopxOracle.sol", ...v2 }, 200, 60);
      }
      if (p === "/v1/quantum/budget") {
        // The calculator turned around: what a budget buys on each quantum computer, at list prices.
        const num = (k, d) => { const v = url.searchParams.get(k); return v == null || v === "" ? d : Number(v); };
        const usdB = num("usd", NaN), tasks = num("tasks", 1), g1 = num("gates_1q", 0), g2 = num("gates_2q", 0);
        if (!(usdB > 0) || usdB > 1e7) return json({ error: "send ?usd=<budget in USD, above 0>" }, 400, 0);
        if (!Number.isInteger(tasks) || tasks < 1 || tasks > 1e6) return json({ error: "tasks must be a whole number from 1 to 1000000" }, 400, 0);
        if (![g1, g2].every((g) => Number.isInteger(g) && g >= 0 && g <= 1e6)) return json({ error: "gates_1q and gates_2q must be whole numbers, 0 or more" }, 400, 0);
        const qrow = await env.DB.prepare("SELECT v FROM kv WHERE k = 'quantum'").first().catch(() => null);
        const need = num("qubits", 0);
        if (!Number.isInteger(need) || need < 0 || need > 100000) return json({ error: "qubits must be a whole number from 0 to 100000" }, 400, 0);
        const t = quantumTable(qrow ? JSON.parse(String(qrow.v)) : null, null);
        const em = url.searchParams.get("mitigation") !== "0";
        const { fit, tooSmall } = fitQubits(em ? withMitigation(t.systems) : t.systems, need);
        return json({ usd: usdB, tasks, gates1q: g1, gates2q: g2, mitigation: em, qubits: need || null, rows: budgetTable(fit, usdB, tasks, g1, g2), tooSmall, retired: retiredSystems(t.systems), analog: analogSystems(t.systems), updatedAt: t.updatedAt ?? null, checked: t.checked,
          note: `analog = machines that run analog programs, not gate circuits: with gates_1q or gates_2q above 0 they are left out of rows, without gates their row carries analog: true. List prices. shots = shots per task you asked for (per program on systems billed per gate, which need gates_1q and gates_2q).${SPLIT_NOTE}; sentAs = how many tasks each one becomes. 0 shots also where the budget buys fewer than the machine's minimum (minShots). needs = the least these tasks cost on that system. seconds = QPU runtime on systems billed by time. Systems sold by subscription or by a reserved hour only are left out. qubits = the qubits the circuit needs: systems with fewer physical qubits are left out and listed in tooSmall; a system whose qubit count we do not have stays in. retired = systems the maker has retired: their list price stays in /v1/quantum while a cloud still publishes it, and they are left out of rows.` }, 200, 300);
      }
      if (p === "/v1/quantum/clean") {
        // What a shot with no gate error costs: the bill for one task divided by the share of shots the stated gate fidelities leave clean.
        const num = (k, d) => { const v = url.searchParams.get(k); return v == null || v === "" ? d : Number(v); };
        const shots = num("shots", 1000), g1 = num("gates_1q", 0), g2 = num("gates_2q", 0);
        if (!Number.isInteger(shots) || shots < 1 || shots > 1e6) return json({ error: "shots must be a whole number from 1 to 1000000" }, 400, 0);
        if (![g1, g2].every((g) => Number.isInteger(g) && g >= 0 && g <= 1e5)) return json({ error: "gates_1q and gates_2q must be whole numbers from 0 to 100000" }, 400, 0);
        const qrow = await env.DB.prepare("SELECT v FROM kv WHERE k = 'quantum'").first().catch(() => null);
        const need = num("qubits", 0);
        if (!Number.isInteger(need) || need < 0 || need > 100000) return json({ error: "qubits must be a whole number from 0 to 100000" }, 400, 0);
        const t = quantumTable(qrow ? JSON.parse(String(qrow.v)) : null, null);
        const em = url.searchParams.get("mitigation") !== "0";
        const { fit, tooSmall } = fitQubits(em ? withMitigation(t.systems) : t.systems, need);
        return json({ shots, gates1q: g1, gates2q: g2, mitigation: em, qubits: need || null, rows: cleanTable(fit, shots, g1, g2), crossings: cleanCross(fit, shots, g1), tooSmall: tooSmall.filter((s) => FIDELITY[s.system]), retired: retiredSystems(t.systems), updatedAt: t.updatedAt ?? null, checked: t.checked, fidelityChecked: FIDELITY_CHECKED,
          note: `An estimate, not a measurement. cleanShare = f1^gates_1q * f2^gates_2q: the share of shots in which no gate failed if gate errors are independent. f1 and f2 are the gate fidelities each maker states, measured in its own way on its own date. Readout errors, idle errors, crosstalk and the extra gates a machine with limited connectivity needs are not counted; error mitigation and the algorithm's own tolerance are not credited. perCleanShot = the bill for these shots divided by the clean shots.${SPLIT_NOTE}; tasks = how many, where it is more than one. crossings = pairs billed per task and shot where a dearer machine with a better stated two-qubit fidelity gives cheaper clean shots from gates2q two-qubit gates on; pairs that cross only where less than one clean shot is left are not listed. List prices. qubits = the qubits the circuit needs: systems with fewer physical qubits are left out and listed in tooSmall; a system whose qubit count we do not have stays in. retired = systems the maker has retired: their list price stays in /v1/quantum while a cloud still publishes it, and they are left out of rows.` }, 200, 300);
      }
      if (p === "/v1/quantum/need") {
        // The clean-shot table turned around: shots to buy for a wanted number of shots with no gate error, and the bill.
        const num = (k, d) => { const v = url.searchParams.get(k); return v == null || v === "" ? d : Number(v); };
        const clean = num("clean_shots", 1000), g1 = num("gates_1q", 0), g2 = num("gates_2q", 0);
        if (!Number.isInteger(clean) || clean < 1 || clean > 1e6) return json({ error: "clean_shots must be a whole number from 1 to 1000000" }, 400, 0);
        if (![g1, g2].every((g) => Number.isInteger(g) && g >= 0 && g <= 1e5)) return json({ error: "gates_1q and gates_2q must be whole numbers from 0 to 100000" }, 400, 0);
        const qrow = await env.DB.prepare("SELECT v FROM kv WHERE k = 'quantum'").first().catch(() => null);
        const need = num("qubits", 0);
        if (!Number.isInteger(need) || need < 0 || need > 100000) return json({ error: "qubits must be a whole number from 0 to 100000" }, 400, 0);
        const t = quantumTable(qrow ? JSON.parse(String(qrow.v)) : null, null);
        const em = url.searchParams.get("mitigation") !== "0";
        const { fit, tooSmall } = fitQubits(em ? withMitigation(t.systems) : t.systems, need);
        return json({ cleanShots: clean, gates1q: g1, gates2q: g2, mitigation: em, qubits: need || null, rows: cleanNeed(fit, clean, g1, g2), tooSmall: tooSmall.filter((s) => FIDELITY[s.system]), retired: retiredSystems(t.systems), updatedAt: t.updatedAt ?? null, checked: t.checked, fidelityChecked: FIDELITY_CHECKED,
          note: `An estimate, not a measurement. shots = clean_shots / cleanShare, rounded up: the shots to buy so that on average clean_shots of them have no gate error, where cleanShare = f1^gates_1q * f2^gates_2q from the gate fidelities each maker states. cost = that many shots at list price.${SPLIT_NOTE}; tasks = how many, where it is more than one. Azure's limits are not applied. shots and cost are null where the run would pass a billion shots. Readout errors, idle errors, crosstalk and routing gates are not counted, so real machines need more. qubits = the qubits the circuit needs: systems with fewer physical qubits are left out and listed in tooSmall; a system whose qubit count we do not have stays in. retired = systems the maker has retired: their list price stays in /v1/quantum while a cloud still publishes it, and they are left out of rows.` }, 200, 300);
      }
      if (p === "/v1/quantum/circuit") {
        // A circuit as text in, the bill out: count its qubits and gates, then price a task of it on every machine it fits on.
        let text = url.searchParams.get("qasm") ?? "";
        if (request.method === "POST") {
          const raw = (await request.text()).slice(0, QASM_MAX + 1);
          if (/^\s*\{/.test(raw)) { try { text = String(JSON.parse(raw).qasm ?? ""); } catch { text = raw; } } else text = raw;
        }
        const num = (k, d) => { const v = url.searchParams.get(k); return v == null || v === "" ? d : Number(v); };
        const shots = num("shots", 1000);
        if (!Number.isInteger(shots) || shots < 1 || shots > 1e6) return json({ error: "shots must be a whole number from 1 to 1000000" }, 400, 0);
        let c;
        try { c = countQasm(text); } catch (e) { return json({ error: String(e.message), usage: "POST the OpenQASM text as the body (or JSON {\"qasm\": \"...\"}), or GET ?qasm=<text> for a short circuit. Optional: shots, mitigation=0." }, 400, 0); }
        const qrow = await env.DB.prepare("SELECT v FROM kv WHERE k = 'quantum'").first().catch(() => null);
        const t = quantumTable(qrow ? JSON.parse(String(qrow.v)) : null, null);
        const em = url.searchParams.get("mitigation") !== "0";
        const { fit, tooSmall } = fitQubits(em ? withMitigation(t.systems) : t.systems, c.qubits ?? 0);
        return json({ circuit: c, shots, mitigation: em, rows: cleanTable(fit, shots, c.gates1q, c.gates2q), tooSmall: tooSmall.filter((s) => FIDELITY[s.system]), retired: retiredSystems(t.systems), updatedAt: t.updatedAt ?? null, checked: t.checked, fidelityChecked: FIDELITY_CHECKED,
          note: "The circuit is counted as written, not compiled to any machine: a machine with its own gate set or limited connectivity needs more gates than this, so real bills on per-gate clouds and real error are higher. circuit.qubits = the sum of the quantum registers; gates1q and gates2q = gates on one and on two qubits, a gate on a whole register counted once per qubit, gates defined in the text expanded. ccx, ccz and cswap are broken into one- and two-qubit gates by the textbook (circuit.expanded says how many); other gates on three or more qubits that the text does not define are not counted and are listed in circuit.unknown. Measurements, resets and barriers are not gates. rows = one task of these shots on every machine the circuit fits on, as in /v1/quantum/clean: cost is the bill, perCleanShot an estimate from stated gate fidelities. The text is not stored." }, 200, 0);
      }
      if (p === "/v1/quantum/clouds") {
        // Machines sold in more than one cloud: the bill for one task in each, and where the cheaper one flips.
        const num = (k, d) => { const v = url.searchParams.get(k); return v == null || v === "" ? d : Number(v); };
        const shots = num("shots", 1000), g1 = num("gates_1q", 0), g2 = num("gates_2q", 0);
        if (!Number.isInteger(shots) || shots < 1 || shots > 1e6) return json({ error: "shots must be a whole number from 1 to 1000000" }, 400, 0);
        if (![g1, g2].every((g) => Number.isInteger(g) && g >= 0 && g <= 1e6)) return json({ error: "gates_1q and gates_2q must be whole numbers, 0 or more" }, 400, 0);
        const qrow = await env.DB.prepare("SELECT v FROM kv WHERE k = 'quantum'").first().catch(() => null);
        const t = quantumTable(qrow ? JSON.parse(String(qrow.v)) : null, null);
        const em = url.searchParams.get("mitigation") !== "0";
        return json({ shots, gates1q: g1, gates2q: g2, mitigation: em, machines: sameMachine(em ? withMitigation(t.systems) : t.systems, shots, g1, g2), updatedAt: t.updatedAt ?? null, checked: t.checked,
          note: `List prices for one task of these shots.${SPLIT_NOTE}. kind gates: the second cloud bills every gate once per shot with a minimum per program; below minShots the first cloud is cheaper for any circuit, above it the second is cheaper up to maxGates2q two-qubit gates. kind runtime: the second cloud bills the seconds a job runs, so it is cheaper only if the job finishes faster than breakEvenSeconds. Same machine does not mean same service: queues, limits and access differ between clouds. The per-gate cloud (IonQ on Azure Quantum) is priced with error mitigation on, as it is by default there; mitigation=0 prices it switched off, which lowers its minimum per program. The other cloud's price list has no line for it.` }, 200, 300);
      }
      if (p === "/v1/quantum/hours") {
        // A whole machine for some hours, and the H100s the same money rents.
        const v = url.searchParams.get("hours"), hours = v == null || v === "" ? 24 : Number(v);
        if (!Number.isInteger(hours) || hours < 1 || hours > 8760) return json({ error: "hours must be a whole number from 1 to 8760" }, 400, 0);
        const qrow = await env.DB.prepare("SELECT v FROM kv WHERE k = 'quantum'").first().catch(() => null);
        const gpu = (await latestIndex(env.DB).catch(() => null))?.gpus?.find((g) => g.gpu === "H100_SXM")?.index ?? null;
        const t = quantumTable(qrow ? JSON.parse(String(qrow.v)) : null, null);
        return json({ hours, h100SxmPerHour: gpu, rows: hoursTable(t.systems, hours, gpu), updatedAt: t.updatedAt ?? null, checked: t.checked,
          note: "cost = perHour × hours at list price. hourKind reservation: the whole machine is yours for the hour, used or not. hourKind runtime: you pay only for the time your jobs run on the machine, so hours here are hours of running. Whether a machine is free for that many hours in a row is in no price list. h100s = how many H100 SXM GPUs the same money rents for the same hours at the FLOPX index, h100Hours = how many hours of one; null while there is no fresh index. A quantum hour and a GPU hour do different work: the comparison is of price only. Rates that need a yearly commitment, retired machines and machines without an hourly price in USD are left out. analog: true marks a machine that runs analog programs, not gate circuits." }, 200, 300);
      }
      if (p === "/v1/quantum/reserve") {
        // A run paid per task and shot against one reserved hour of the same machine.
        const num = (k, d) => { const v = url.searchParams.get(k); return v == null || v === "" ? d : Number(v); };
        const tasks = num("tasks", 1), shots = num("shots", 1000), need = num("qubits", 0);
        if (!Number.isInteger(tasks) || tasks < 1 || tasks > 1e6) return json({ error: "tasks must be a whole number from 1 to 1000000" }, 400, 0);
        if (!Number.isInteger(shots) || shots < 1 || shots > 1e9) return json({ error: "shots must be a whole number from 1 to 1000000000" }, 400, 0);
        if (!Number.isInteger(need) || need < 0 || need > 100000) return json({ error: "qubits must be a whole number from 0 to 100000" }, 400, 0);
        const qrow = await env.DB.prepare("SELECT v FROM kv WHERE k = 'quantum'").first().catch(() => null);
        const t = quantumTable(qrow ? JSON.parse(String(qrow.v)) : null, null);
        const { fit, tooSmall } = fitQubits(t.systems, need);
        return json({ tasks, shots, qubits: need || null, rows: reserveTable(fit, tasks, shots), tooSmall, updatedAt: t.updatedAt ?? null, checked: t.checked,
          note: `List prices of AWS Braket, which sells the same machine per task and shot and by the reserved hour. onDemand = tasks × (per task + shots × per shot).${SPLIT_NOTE}; sentAs = the tasks in all, where the limit adds some. ofHour = onDemand divided by one reserved hour: 0.02 means the run costs 2% of it. breakEvenShots = the shots per task you asked for from which paying per shot costs as much as the hour, and breakEvenTasks = how many tasks AWS would take them in. cheaper = reservedHour only says the on-demand bill is larger than one hour: the booking wins only if the whole run fits in that hour, and how many shots a machine takes in an hour depends on the machine and the circuit and is in no price list. A reservation also buys a place without a queue, which is not priced here. analog: true marks a machine that runs analog programs, not gate circuits. Other clouds do not sell both ways and are left out.` }, 200, 300);
      }
      if (p === "/v1/quantum/history") {
        // The archive of AWS price lists is fixed; only our own log of later changes is read from the database.
        const lrow = await env.DB.prepare("SELECT v FROM kv WHERE k = 'quantum_log'").first().catch(() => null);
        return json(quantumHistory(lrow ? JSON.parse(String(lrow.v)) : null), 200, 3600);
      }
      if (p === "/v1/quantum") {
        const rows = (await env.DB.prepare("SELECT k, v FROM kv WHERE k IN ('quantum', 'quantum_log')").all().catch(() => null))?.results ?? [];
        const kv = Object.fromEntries(rows.map((r) => [r.k, JSON.parse(String(r.v))]));
        const data = await latestIndex(env.DB);
        const h100 = data?.gpus?.find((g) => g.gpu === "H100_SXM") ?? null;
        return json(quantumTable(kv.quantum ?? null, h100, kv.quantum_log ?? null), 200, 300);
      }
      if (p === "/v1/models") return json({ models: MODELS.map(({ id, label, params }) => ({ id, label, params })), quant: Object.keys(QUANT) }, 200, 3600);
      if (p === "/v1/fit") {
        // Either a known model (+quant, ctx, batch) or a raw memory need in GB.
        const sp = url.searchParams, quant = sp.get("quant") ?? "fp16";
        const ctx = Math.min(Math.max(+(sp.get("ctx") ?? 8192) || 8192, 256), 1_000_000), batch = Math.min(Math.max(+(sp.get("batch") ?? 1) || 1, 1), 256);
        let need, model = null;
        if (sp.get("gb")) need = { total: +sp.get("gb") };
        else {
          model = MODEL_BY_ID[sp.get("model") ?? ""];
          if (!model) return json({ error: "model must be one of " + MODELS.map((m) => m.id).join(", ") + " (or pass gb=<memory in GB>)" }, 400);
          if (!QUANT[quant]) return json({ error: "quant must be one of " + Object.keys(QUANT).join(", ") }, 400);
          need = requiredGb(model, { quant, ctx, batch });
        }
        if (!(need.total > 0 && need.total < 10_000)) return json({ error: "gb must be between 0 and 10000" }, 400);
        const data = await latestIndex(env.DB);
        if (!data) return json({ error: "no data yet" }, 503, 0);
        return json({ model: model?.id ?? null, quant: model ? quant : null, ctx: model ? ctx : null, batch: model ? batch : null, needGb: need, updatedAt: data.updatedAt, setups: fit(data.gpus, need.total) });
      }
      const h = p.match(/^\/v1\/history\/([A-Z0-9_]+)$/);
      if (h) {
        const gpu = h[1], range = url.searchParams.get("range") ?? "7d";
        if (!GPU_BY_ID[gpu]) return json({ error: "unknown gpu", gpus: GPUS.map((g) => g.id) }, 404);
        if (!RANGES[range]) return json({ error: "range must be one of " + Object.keys(RANGES).join(", ") }, 400);
        const hist = await history(env.DB, gpu, range);
        // moves: why the series moved. indexChange is first to last; likeForLike leaves out marketplaces joining or leaving.
        return json({ gpu, range, points: hist.points, moves: hist.moves }, 200, 60);
      }
      if (p === "/v1/token/ohlcv") {
        const tf = url.searchParams.get("tf") ?? "15m";
        if (!TOKEN_TF[tf]) return json({ error: "tf must be one of " + Object.keys(TOKEN_TF).join(", ") }, 400);
        // Candles from our own on-chain swap log; USD via the current ETH price from DexScreener.
        const ethUsd = await ethUsdNow(env.DB, fetchFn);
        if (!ethUsd) return json({ error: "eth price unavailable" }, 502, 0);
        const { results } = await env.DB.prepare("SELECT ts, price_eth, eth FROM token_swaps ORDER BY block, log_index").all();
        return json({ pair: XFLOP.pair, tf, source: "robinhood-chain swaps", candles: swapCandles(results, TOKEN_TF[tf], ethUsd) }, 200, 60);
      }
      if (p === "/v1/token/supply" || p === "/v1/token/supply/total" || p === "/v1/token/supply/circulating") {
        const s = await supplyFor(env.DB, fetchFn);
        // CoinGecko/CMC supply endpoints expect a bare number as text.
        if (p.endsWith("/total") || p.endsWith("/circulating")) {
          return new Response(String(p.endsWith("/total") ? s.total : s.circulating), { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=300", ...CORS } });
        }
        return json({ token: XFLOP.token, chain: "Robinhood Chain", decimals: 18, maxSupply: 1e9, mintable: false, burnWallet: DEAD, ...s }, 200, 300);
      }
      if (p === "/v1/token/stats") {
        const s = await tokenStatsSafe(env.DB, fetchFn);
        return s ? json({ token: XFLOP.token, pair: XFLOP.pair, ...s }, 200, 60) : json({ error: "pair not found" }, 502, 0);
      }
      const c = p.match(/^\/v1\/candles\/([A-Z0-9_]+)$/);
      if (c) {
        const gpu = c[1], interval = url.searchParams.get("interval") ?? "1h";
        if (!GPU_BY_ID[gpu]) return json({ error: "unknown gpu", gpus: GPUS.map((g) => g.id) }, 404);
        if (!INTERVALS[interval]) return json({ error: "interval must be one of " + Object.keys(INTERVALS).join(", ") }, 400);
        const [step, span] = INTERVALS[interval];
        const { results } = await env.DB.prepare("SELECT ts, idx, by_provider FROM points WHERE gpu = ? AND ts >= ? ORDER BY ts").bind(gpu, Date.now() - span).all();
        const names = Object.fromEntries(((await latestIndex(env.DB))?.providers ?? []).map((x) => [x.id, x.name]));
        const rows = results.map((r) => { let by = {}; try { by = JSON.parse(r.by_provider || "{}"); } catch { /* no sources known for this run */ } return { ts: r.ts, by }; });
        // sourceChanges: candles in which a marketplace joined or left the index. A jump there may not be a price move.
        return json({ gpu, interval, candles: toCandles(results.map((r) => [r.ts, r.idx]), step), sourceChanges: candleSourceChanges(rows, step, names) }, 200, 60);
      }
      return json({ error: "not found" }, 404);
    } catch (e) {
      console.error(e);
      return json({ error: "internal error" }, 500, 0);
    }
  }
  // Price badge for READMEs and other sites: /badge/H100_SXM.svg (?theme=dark).
  // With ?price=3.70 it compares that price with the index, for a shop to put next to its own rate.
  if (p.startsWith("/badge/")) {
    const id = badgeGpu(p), g = id && GPU_BY_ID[id];
    const svg = (body, status, maxAge) => new Response(body, { status, headers: { "content-type": "image/svg+xml; charset=utf-8", "cache-control": `public, max-age=${maxAge}`, ...CORS } });
    if (!g) return svg(badgeSvg({ label: "unknown GPU" }), 404, 300);
    const theme = url.searchParams.get("theme") === "dark" ? "dark" : "light", quote = quotedPrice(url.searchParams.get("price"));
    if (quote === null) return svg(badgeSvg({ label: g.label }, { theme, quote }), 400, 300);
    try {
      const row = ((await latestIndex(env.DB))?.gpus ?? []).find((x) => x.gpu === id);
      return svg(badgeSvg({ label: g.label, price: row?.index, change24h: row?.change24h }, { theme, quote }), 200, 300);
    } catch (e) {
      console.error(e);
      return svg(badgeSvg({ label: g.label }, { theme, quote }), 200, 60);
    }
  }
  return env.ASSETS ? env.ASSETS.fetch(request) : new Response("not found", { status: 404 });
}

/**
 * Public GET answers of the API are kept in Cloudflare's cache for as long as their max-age says, so a page many
 * people open reads the database once, not once per visitor. Nothing tied to a key, a wallet or a payment is cached.
 */
async function cached(request, env, ctx) {
  const url = new URL(request.url);
  // Who reads the API: one counter per day, endpoint and kind of caller, written after the answer (see usage.js).
  ctx?.waitUntil?.(countHit(env.DB, request));
  const shared = request.method === "GET" && url.pathname.startsWith("/v1/") && typeof caches !== "undefined"
    && !keyFrom(request, url) && !request.headers.get("payment-signature") && !request.headers.get("x-payment");
  if (!shared) return handle(request, env);
  const cache = caches.default, hit = await cache.match(request).catch(() => null);
  if (hit) return hit;
  const res = await handle(request, env);
  const age = Number(/max-age=(\d+)/.exec(res.headers.get("cache-control") || "")?.[1] || 0);
  if (res.status === 200 && age > 0 && !res.headers.get("payment-response")) ctx.waitUntil(cache.put(request, res.clone()).catch(() => {}));
  return res;
}

export default {
  /** @param {Request} request @param {any} env */
  fetch: (request, env, ctx) => cached(request, env, ctx),

  /** @param {ScheduledController} _c @param {any} env @param {ExecutionContext} ctx */
  async scheduled(_c, env, ctx) {
    if (_c.cron === CHAIN_CRON) { chainJobs(env, ctx); return; }
    // The oracle runs on its own trigger: one Worker invocation has a subrequest limit, and collect + swaps use most of it.
    if (_c.cron === ORACLE_CRON) {
      ctx.waitUntil((async () => {
        const idx = await latestIndex(env.DB);
        if (!idx) return;
        // Basket indices ride along as extra rows ("IDX_COMPUTE"): same oracle push, same alert check.
        const extra = basketRows(await baskets(env.DB).catch((e) => { console.warn(`baskets skipped: ${e.message}`); return null; }));
        const run = { at: Date.parse(idx.updatedAt), rows: [...idx.gpus, ...extra] };
        // Price alerts: same trigger, so the collector keeps its subrequests.
        ctx.waitUntil(checkAlerts(env.DB, fetch, { ...idx, gpus: run.rows })
          .then((r) => { if (r.sent || r.failed) console.log(`alerts sent ${r.sent}, failed ${r.failed}`); })
          .catch((e) => console.warn(`alerts check failed: ${e.message}`)));
        // The day's prices in the Telegram channel, once a day (no-op until TG_BOT_TOKEN and TG_CHANNEL are set).
        ctx.waitUntil(dailyPost(env, idx).then((r) => { if (/sent|refused|no answer/.test(r)) console.log(`daily post: ${r}`); }).catch((e) => console.warn(`daily post failed: ${e.message}`)));
        // On-chain oracle (no-op until ORACLE_ADDRESS and ORACLE_KEY are set).
        let st; const used = {};
        // Anchor: a root over the raw runs since the last anchored one rides along in the push calldata.
        let anchor = null;
        try {
          const { results: pend } = await env.DB.prepare("SELECT ts, hash FROM raw_runs WHERE ts > (SELECT COALESCE(MAX(to_ts), 0) FROM anchors) AND ts <= ? ORDER BY ts").bind(run.at).all();
          if (pend?.length) anchor = { root: await anchorRoot(pend), from: Number(pend[0].ts), to: Number(pend[pend.length - 1].ts), runs: pend.length };
        } catch (e) { console.warn(`anchor skipped: ${e.message}`); }
        try {
          const tx = await pushOracle(env, run, anchor ? encodeAnchor(anchor.root, anchor.from, anchor.to) : "", used);
          st = { at: Date.now(), ok: true, tx }; if (tx) console.log(`oracle push ${tx}`);
          if (tx && anchor) await env.DB.prepare("INSERT OR REPLACE INTO anchors (root, from_ts, to_ts, runs, tx, at) VALUES (?, ?, ?, ?, ?, ?)")
            .bind(anchor.root, anchor.from, anchor.to, anchor.runs, tx, Date.now()).run().catch((e) => console.warn(`anchor not saved: ${e.message}`));
        }
        catch (e) { st = { at: Date.now(), ok: false, error: String([e.shortMessage, e.details, e.cause?.message].filter(Boolean).join(" / ") || e.message).slice(0, 400) }; console.warn(`oracle push failed: ${st.error}`); }
        const kv = "INSERT INTO kv (k, v, ts) VALUES (?, ?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v, ts = excluded.ts";
        if (env.ORACLE_ADDRESS) await env.DB.prepare(kv).bind("oracle", JSON.stringify(st), st.at).run().catch(() => {});
        if (st.ok && st.tx) await env.DB.prepare(kv).bind("oracle_push", JSON.stringify(st), st.at).run().catch(() => {});
        // A failed attempt used to leave no trace once the next one succeeded. Keep the last 200, for /v1/oracle/tracking.
        if (!st.ok && env.ORACLE_ADDRESS) {
          const old = await env.DB.prepare("SELECT v FROM kv WHERE k = 'oracle_fails'").first().catch(() => null);
          const list = [...(old ? JSON.parse(String(old.v)).list ?? [] : []), { at: st.at, error: String(st.error).slice(0, 160) }].slice(-200);
          await env.DB.prepare(kv).bind("oracle_fails", JSON.stringify({ since: old ? JSON.parse(String(old.v)).since ?? st.at : st.at, list }), st.at).run().catch(() => {});
        }
        // Hourly fixings on oracle v2 (no-op until ORACLE_V2_ADDRESS is set). The state remembers the last hour seen complete on-chain.
        if (env.ORACLE_V2_ADDRESS && env.ORACLE_KEY) {
          const row = await env.DB.prepare("SELECT v FROM kv WHERE k = 'oracle_v2'").first().catch(() => null);
          const prev = row ? JSON.parse(String(row.v)) : {}, hour = Math.floor(run.at / HOUR);
          if (prev.hour !== hour) {
            let s2;
            try { const r = await pushFixings(env, run, used.nonce == null ? null : used.nonce + 1); s2 = { ...prev, at: Date.now(), ok: true, error: null, ...(r.done ? { hour } : {}), ...(r.tx ? { tx: r.tx, pushedAt: Date.now() } : {}) }; }
            catch (e) { s2 = { ...prev, at: Date.now(), ok: false, error: String(e.shortMessage || e.message).slice(0, 300) }; console.warn(`fixings push failed: ${s2.error}`); }
            await env.DB.prepare(kv).bind("oracle_v2", JSON.stringify(s2), s2.at).run().catch(() => {});
          }
        }
        // Gas watch: sample the oracle wallet once an hour, keep 48 samples, warn the operator below 2 days of runway.
        try {
          const row = await env.DB.prepare("SELECT v FROM kv WHERE k = 'oracle_gas'").first().catch(() => null);
          const prev = row ? JSON.parse(String(row.v)) : { samples: [], warned: 0 };
          const now = Date.now();
          if (env.ORACLE_KEY && now - (prev.samples.at(-1)?.at ?? 0) >= HOUR - 60_000) {
            const g = await oracleGas(env);
            const samples = [...prev.samples, { at: now, eth: g.eth }].slice(-48);
            const rw = gasRunway(samples);
            let warned = prev.warned ?? 0;
            if (env.OPS_WEBHOOK && rw.daysLeft != null && rw.daysLeft < GAS_WARN_DAYS && now - warned > DAY) {
              const text = `FLOPX ops · oracle gas is low: ${g.eth.toFixed(5)} ETH at ${g.address}, about ${rw.daysLeft} days left. Top it up.`;
              const r = await fetch(env.OPS_WEBHOOK, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(chatBody(env.OPS_WEBHOOK, text) ?? { type: "flopx.ops", text }) }).catch(() => null);
              if (r?.ok) warned = now;
            }
            await env.DB.prepare(kv).bind("oracle_gas", JSON.stringify({ address: g.address, eth: g.eth, ...rw, samples, warned }), now).run();
          }
        } catch (e) { console.warn(`gas watch failed: ${e.message}`); }
      })());
      // Daily market brief (once per UTC day, only when the DeepSeek key is set).
      if (env.DEEPSEEK_API_KEY) ctx.waitUntil((async () => {
        const today = new Date().toISOString().slice(0, 10);
        const row = await env.DB.prepare("SELECT v FROM kv WHERE k = 'brief'").first().catch(() => null);
        if (row && JSON.parse(String(row.v)).date === today) return;
        const idx = await latestIndex(env.DB);
        if (!idx) return;
        const b = { ...(await brief(fetch, { key: env.DEEPSEEK_API_KEY, model: env.DEEPSEEK_MODEL }, idx)), date: today, model: env.DEEPSEEK_MODEL || DEFAULT_MODEL };
        await env.DB.prepare("INSERT INTO kv (k, v, ts) VALUES (?, ?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v, ts = excluded.ts").bind("brief", JSON.stringify(b), b.at).run();
      })().catch((e) => console.warn(`brief failed: ${e.message}`)));
      // Example answers for /ask (once per UTC day, same model and data as /v1/ask).
      if (env.DEEPSEEK_API_KEY) ctx.waitUntil((async () => {
        const today = new Date().toISOString().slice(0, 10);
        const row = await env.DB.prepare("SELECT v FROM kv WHERE k = 'ask_examples'").first().catch(() => null);
        if (row && JSON.parse(String(row.v)).date === today) return;
        const idx = await latestIndex(env.DB);
        if (!idx) return;
        const qrow = await env.DB.prepare("SELECT v FROM kv WHERE k = 'quantum'").first().catch(() => null);
        const quantum = quantumTable(qrow ? JSON.parse(String(qrow.v)) : null, idx.gpus.find((g) => g.gpu === "H100_SXM") ?? null);
        const ex = { ...(await examples(fetch, { key: env.DEEPSEEK_API_KEY, model: env.DEEPSEEK_MODEL }, idx, quantum)), date: today, model: env.DEEPSEEK_MODEL || DEFAULT_MODEL };
        if (!ex.items.length) return;
        await env.DB.prepare("INSERT INTO kv (k, v, ts) VALUES (?, ?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v, ts = excluded.ts").bind("ask_examples", JSON.stringify(ex), ex.at).run();
      })().catch((e) => console.warn(`examples failed: ${e.message}`)));
      // Quantum list prices: refresh from the AWS Price List API twice a day.
      ctx.waitUntil((async () => {
        const row = await env.DB.prepare("SELECT v, ts FROM kv WHERE k = 'quantum'").first().catch(() => null);
        if (row && Date.now() - Number(row.ts) < REFRESH_MS) return;
        const q = await fetchBraket(fetch);
        // Record every price that moved since the previous read, before the snapshot is replaced.
        const changes = diffBraket(row ? JSON.parse(String(row.v)) : null, q);
        const lrow = await env.DB.prepare("SELECT v FROM kv WHERE k = 'quantum_log'").first().catch(() => null);
        if (changes.length || !lrow) {
          const log = appendLog(lrow ? JSON.parse(String(lrow.v)) : null, changes, q.fetchedAt);
          await env.DB.prepare("INSERT INTO kv (k, v, ts) VALUES (?, ?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v, ts = excluded.ts").bind("quantum_log", JSON.stringify(log), q.fetchedAt).run();
        }
        await env.DB.prepare("INSERT INTO kv (k, v, ts) VALUES (?, ?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v, ts = excluded.ts").bind("quantum", JSON.stringify(q), q.fetchedAt).run();
      })().catch((e) => console.warn(`quantum refresh failed: ${e.message}`)));
      return;
    }
    ctx.waitUntil(
      (async () => {
        let run = await collect(fetch);
        for (const pr of run.providers) if (!pr.ok) console.warn(`provider ${pr.id} failed: ${pr.error}`);
        try { run = await smoothRun(env.DB, run); }
        catch (e) { console.warn(`smoothing failed, storing raw run: ${e.message}`); }
        await store(env.DB, run);
        try {
          const raw = rawRecord(run.at, METHOD_VERSION, run.observations);
          await env.DB.batch([
            env.DB.prepare("INSERT OR REPLACE INTO raw_runs (ts, hash, data) VALUES (?, ?, ?)").bind(run.at, await sha256(raw), raw),
            env.DB.prepare("DELETE FROM raw_runs WHERE ts < ?").bind(run.at - RAW_RETENTION),
          ]);
        } catch (e) { console.warn(`raw run not stored: ${e.message}`); }
        await env.DB.prepare("INSERT INTO kv (k, v, ts) VALUES ('quality', ?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v, ts = excluded.ts")
          .bind(JSON.stringify(qualitySnapshot(run.at, run.rows)), run.at).run().catch((e) => console.warn(`quality snapshot failed: ${e.message}`));
        console.log(`stored ${run.rows.length} GPUs at ${new Date(run.at).toISOString()}`);
      })(),
    );
  },
};

/** $XFLOP swaps for the token chart and the supply feed, on their own cron trigger. @param {any} env @param {ExecutionContext} ctx */
function chainJobs(env, ctx) {
  const kv = "INSERT INTO kv (k, v, ts) VALUES (?, ?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v, ts = excluded.ts";
  ctx.waitUntil(readSupplyLive(fetch).then((s) => saveSupply(env.DB, s)).catch((e) => console.warn(`supply read failed: ${e.message}`)));
  ctx.waitUntil(syncSwaps(env.DB, fetch)
    .then((n) => env.DB.prepare(kv).bind("swaps", JSON.stringify({ ok: true, synced: n }), Date.now()).run())
    .catch((e) => env.DB.prepare(kv).bind("swaps", JSON.stringify({ ok: false, error: String(e.message).slice(0, 200) }), Date.now()).run().catch(() => {})));
}

/** Conservative XFLOP price in USD for valuing a burn (see burnPriceEth), or null. */
/** Pay-per-use tools. Prices in micro-USD; burning XFLOP takes XFLOP_DISCOUNT off. */
/** The most row text a JSON export carries, in bytes: gateways that resell the exports refuse a response above 1 MB. */
const SPLIT_NOTE = " A run over a machine's limit (maxShots in /v1/quantum) is priced as several tasks, each with its task fee";
const EXPORT_JSON_CAP = 900_000;
const PAID = [
  { id: "ask", path: "POST /v1/ask", micro: PRICE_MICRO, what: "One AI answer beyond the free daily limit" },
  { id: "custom-basket", path: "GET /v1/baskets/custom?gpus=A,B,C", micro: 100_000, what: "A basket index of your own GPUs (2 to 12): level and hourly series, base 100" },
  { id: "export-gpu", path: "GET /v1/export?gpu=H100_SXM", micro: 500_000, what: "CSV of one GPU: every 5-minute run of the last 30 days with price, range, sources, offers and GPUs rentable. Free sample: add &preview" },
  { id: "export-all", path: "GET /v1/export?gpu=all", micro: 2_000_000, what: "CSV of every GPU: hourly averages of the last 90 days. Free sample: add &preview" },
];

/**
 * x402 gate for a paid tool: a 402 with payment options, or the charge result.
 * @returns {Promise<{response?: Response, paid?: {payer:string, balanceMicro:number, tx?:string}}>}
 */
/** A plain GET of a paid address with no query and no payment: x402 directories probe it this way and expect
 *  the price (402), not a 400. With a payment attached it still gets the 400, before anything is charged. */
const bareUnpaid = (request, url) => request.method === "GET" && !url.search && !request.headers.get("payment-signature") && !request.headers.get("x-payment");
const bareTool = (id, hint) => { const t = PAID.find((x) => x.id === id); return { ...t, what: `${t.what}. ${hint}` }; };

async function gate(request, env, url, fetchFn, tool) {
  // The standard "exact" scheme is offered on every paid tool, at that tool's price, when the relayer is set.
  const payTo = env.X402_PAY_TO || PAY_TO, exact = !!env.X402_RELAYER_KEY;
  const ethUsd = () => ethUsdNow(env.DB, fetchFn);
  const xflopUsd = () => xflopBurnUsd(env.DB, ethUsd);
  const need = async (error, balanceMicro) => ({ response: paymentRequiredResponse(paymentRequired(url.origin + url.pathname + url.search, await ethUsd(), { payTo, error, balanceMicro, exact, xflopUsd: await xflopUsd(), priceMicro: tool.micro, description: tool.what }), CORS) });
  const pay = parsePayment(request.headers.get("payment-signature") || request.headers.get("x-payment"));
  if (!pay) return need(`payment required: ${usd(tool.micro)} USD, or ${usd(tool.micro * (1 - XFLOP_DISCOUNT))} USD by burning XFLOP`);
  if (pay.kind === "exact" && !exact) return need("the exact scheme is not enabled here; use flopx-transfer (see howToPay)");
  try {
    if (pay.kind === "exact") return { paid: await chargeExact(env.DB, fetchFn, pay, { relayerKey: env.X402_RELAYER_KEY, payTo, price: tool.micro }) };
    return { paid: { ...(await charge(env.DB, fetchFn, pay, ethUsd, { payTo, xflopUsdFn: xflopUsd, price: tool.micro })), tx: pay.txHash } };
  }
  catch (e) {
    if (!(e instanceof PaymentError)) { console.warn(`x402 charge failed: ${e.message}`); return { response: json({ error: "could not check the payment on-chain, retry in a minute" }, 502, 0) }; }
    return need(e.message, e.balanceMicro);
  }
}

/** USD per ETH: the on-chain ETH/USDG pool first, then whatever the token stats can tell. */
async function ethUsdNow(db, fetchFn) {
  const onChain = await ethUsdOnChain(fetchFn);
  if (onChain) return onChain;
  const st = await tokenStatsSafe(db, fetchFn);
  return st?.priceUsd && st?.priceNative ? st.priceUsd / st.priceNative : null;
}

async function xflopBurnUsd(db, ethUsdFn) {
  try {
    const since = Date.now() - 3_600_000;
    const [{ results }, last] = await Promise.all([
      db.prepare("SELECT ts, price_eth FROM token_swaps WHERE ts > ?").bind(since).all(),
      db.prepare("SELECT price_eth FROM token_swaps ORDER BY ts DESC LIMIT 1").first(),
    ]);
    const pe = burnPriceEth(results ?? [], last);
    if (!pe) return null;
    const eth = await ethUsdFn();
    return eth > 0 ? pe * eth : null;
  } catch { return null; }
}

/** Public table of access tiers: what each XFLOP balance unlocks. */
function tierTable() {
  const row = (id, min, label) => ({ tier: id, label, minXflop: min, requestsPerMinute: LIMITS[id], askPerDay: ASK_LIMITS[id], alerts: ALERT_LIMITS[id] ?? null });
  return [row("anon", null, "No key"), row("free", 0, "Any wallet"), ...[...TIERS].reverse().map((t) => row(t.id, t.min, t.id[0].toUpperCase() + t.id.slice(1)))];
}
