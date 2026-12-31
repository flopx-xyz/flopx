// Runtime-agnostic tests: run in Node (test/node.test.js) or a browser (test/run.html).
import { normalizeGpu, GPUS } from "../src/gpus.js";
import "../web/own-math.js";
import "../web/train-math.js";
import "../web/power-math.js";
import { dailyText, dailyPost } from "../src/channel.js";
import { median, quantile } from "../src/stats.js";
import { parseGeckoPool, tokenStats, tokenStatsSafe, ownStats, STATS_MAX_AGE } from "../src/token.js";
import { ethUsdFromSlot0, ethUsdOnChain } from "../src/swaps.js";
import { burnSummary } from "../src/x402.js";
import { badgeSvg, badgeGpu, badgePrice, againstIndex, quotedPrice } from "../src/badge.js";
import { md, entries, notes } from "../scripts/release-notes.mjs";
import { buildReport, reportPeriod } from "../src/report.js";
import { buildSettlement, settlementTime } from "../src/settlement.js";
import { buildHistory } from "../src/uptime.js";
import { buildVolatility, METHOD_SINCE } from "../src/volatility.js";
import { buildCloud, fetchList, onDemand, SIZES } from "../src/cloud.js";
import { endpoint, callerKind, hit, count as countHit, summarize, source, bySource } from "../src/usage.js";
import { buildTracking, failuresIn } from "../src/tracking.js";
import { computeIndex, smooth, crossOutliers, SMOOTH_MS, HOLD_MS, METHOD_VERSION } from "../src/indexer.js";
import * as vast from "../src/adapters/pending/vast.js";
import * as runpod from "../src/adapters/pending/runpod.js";
import * as verda from "../src/adapters/pending/verda.js";
import * as akash from "../src/adapters/akash.js";
import * as lium from "../src/adapters/lium.js";
import * as nosana from "../src/adapters/nosana.js";
import * as spheron from "../src/adapters/spheron.js";
import { collect, ADAPTERS } from "../src/collect.js";
import { countQasm, QASM_MAX } from "../web/qasm.js";
import { handle, store, smoothRun, toCandles, sourceKey, bucketPoints } from "../src/worker.js";
import { seriesMoves, candleSourceChanges } from "../src/moves.js";
import { priceCheck, priceReach, priceRoute, findGpuId } from "../src/check.js";
import { decodeSwap, parseGtTrades, GT_LOG_BASE, fetchSwaps } from "../src/swaps.js";
import { MODEL_BY_ID, requiredGb, fit } from "../src/fit.js";
import { detailedFit, answer as siroAnswer, SAMPLE } from "../src/fitpaid.js";
import { toPrices, toPush, toFix, gpuId, gpuName, UNKNOWN } from "../src/oracle.js";
import { createNonce, verifyAndIssue, accountFor, parseMessage, tierFor, nextTier, LIMITS, HOLDER_MIN, PARTNERS, partnerTier, tokenBalance, betterTier } from "../src/access.js";
import { privateKeyToAccount } from "viem/accounts";
import { hoursTable, tasksFor, shotBill, breakEven, parseBraket, quantumTable, diffBraket, appendLog, gateCost, OTHER, twoClouds, AWS_DEVICES, budgetBuys, budgetTable, sameMachine, withMitigation, cleanShare, cleanTable, cleanNeed, cleanCross, fitQubits, retiredSystems, analogSystems, FIDELITY, quantumHistory, AWS_HISTORY, reserveTable, machineSlug, machineKey } from "../src/quantum.js";
import { buildPages, machines } from "../scripts/quantum-pages.mjs";
import { readFileSync as readPage, existsSync as pageExists } from "node:fs";
import { fileURLToPath as pagePath } from "node:url";
import { buildBaskets, basketRows, BASE_TS, HOUR as BH } from "../src/baskets.js";
import { providersView, providerSeries } from "../src/providers.js";
import { heartbeat, coverage } from "../src/numbers.js";
import { ask, examples, EXAMPLES, buildContext, takeQuota, cleanQuestion, DEEPSEEK_URL } from "../src/ask.js";
import { checkWebhook, sign, holds, createAlert, checkAlerts, AlertError, MAX_FAILS, targetOf, payload, alertText, chatBody } from "../src/alerts.js";
import { gasRunway } from "../src/oracle.js";
import { paymentRequired, parsePayment, charge, paymentMessage, PaymentError, USDG, PAY_TO, XFLOP_TOKEN, DEAD, BURN_SINCE } from "../src/x402.js";
import { burnPriceEth } from "../src/swaps.js";
import vastFx from "./fixtures/vast.js";
import runpodFx from "./fixtures/runpod.js";
import akashFx from "./fixtures/akash.js";
import liumFx from "./fixtures/lium.js";
import nosanaFx from "./fixtures/nosana.js";

function eq(a, b, msg = "") {
  const A = JSON.stringify(a), B = JSON.stringify(b);
  if (A !== B) throw new Error(`${msg} expected ${B}, got ${A}`);
}
function ok(v, msg = "assertion failed") { if (!v) throw new Error(msg); }

function stubDb({ first = null, all = [] } = {}) {
  const calls = { batch: 0, stmts: 0 };
  const stmt = { bind() { return stmt; }, first: async () => first, all: async () => ({ results: all }), run: async () => ({}) };
  return {
    calls,
    prepare() { calls.stmts++; return stmt; },
    async batch(s) { calls.batch = s.length; return []; },
  };
}

/** D1 stub for alerts: returns rows for SELECT, records bound UPDATE/INSERT statements. */
function alertsDb(rows = [], count = 0) {
  const log = [];
  const mk = (sql) => { const st = { sql, args: [], bind(...a) { st.args = a; return st; },
    first: async () => ({ n: count }), all: async () => ({ results: rows }), run: async () => { log.push(st); return { meta: { changes: 1 } }; } }; return st; };
  return { log, prepare: mk, async batch(sts) { log.push(...sts); return []; } };
}

export const tests = [
  ["normalizeGpu maps provider names", () => {
    const cases = [
      ["H100 SXM", 80, "H100_SXM"], ["NVIDIA H100 80GB HBM3", 80, "H100_SXM"], ["H100 PCIe", 80, "H100_PCIE"],
      ["H100 NVL", 94, "H100_NVL"], ["h100 SXM5", 80, "H100_SXM"], ["H200 SXM", 141, "H200"], ["H200 NVL", 141, "H200_NVL"],
      ["A100 SXM4", 80, "A100_SXM"], ["A100 PCIE", 80, "A100_PCIE"], ["a100 SXM4", 40, "A100_40G"], ["A100 SXM 40GB", 40, "A100_40G"],
      ["MI300X", 192, "MI300X"], ["L40S", 48, "L40S"], ["L40", 48, "L40"], ["A40", 48, "A40"], ["RTX A4000", 16, null],
      ["RTX 6000 Ada", 48, "RTX6000_ADA"], ["RTX 6000Ada", 48, "RTX6000_ADA"], ["RTX PRO 6000 WS", 96, "RTX_PRO_6000"],
      ["pro6000se PCIe", 96, "RTX_PRO_6000"], ["PRO 6000 MIG 24GB", 24, null],
      ["RTX 5090", 32, "RTX5090"], ["RTX 5090D", 32, null], ["RTX 4090", 24, "RTX4090"], ["RTX 4090D", 24, null],
      ["rtx4090 PCIe", 24, "RTX4090"], ["RTX 3090", 24, "RTX3090"], ["RTX 3090 Ti", 24, null], ["rtx3090ti PCIe", 24, null],
      ["B200", 180, "B200"], ["B300 PC", 288, "B300"], ["gtx1050", 2, null], ["", 0, null],
      ["H100 80GB HBM3", 80, "H100_SXM"], ["RTX 6000 Ada Generation", 48, "RTX6000_ADA"], ["B300 SXM6 AC", 288, "B300"],
      ["RTX PRO 6000 Blackwell Server Edition", 96, "RTX_PRO_6000"], ["GB300", 288, null], ["RTX A6000", 48, null],
      ["RTXPRO6000 PCIe", 96, "RTX_PRO_6000"], ["A40 PCIe", 48, "A40"], ["A4000 PCIe", 16, null], ["GH200 PCIe", 96, null], ["A100 80G PCIe", 80, "A100_PCIE"], ["A100 40G SXM4", 40, "A100_40G"],
      ["RTX 3060", 12, "RTX3060"], ["rtx3060 PCIe", 12, "RTX3060"], ["NVIDIA 3060", undefined, "RTX3060"], ["RTX 3060", 8, null], ["RTX 3060 8GB", undefined, null], ["rtx3060ti PCIe", 8, null], ["RTX 3060 Ti", 8, null],
      ["RTX 4070", 12, "RTX4070"], ["NVIDIA GeForce RTX 4070", 12, "RTX4070"], ["RTX 4070 Ti", 12, null], ["RTX 4070 SUPER", 12, null], ["RTX 4070 Ti SUPER", 16, null], ["RTX 4070 Laptop GPU", 8, null],
      ["RTX 5070", 12, "RTX5070"], ["RTX 5070 Ti", 16, null], ["RTX 5080", 16, "RTX5080"], ["RTX 4060", 8, null], ["RTX 3080", 10, null],
    ];
    for (const [raw, vram, want] of cases) eq(normalizeGpu(raw, vram), want, `normalizeGpu(${raw})`);
  }],

  ["median and quantile", () => {
    eq(median([3, 1, 2]), 2); eq(median([4, 1, 3, 2]), 2.5); ok(Number.isNaN(median([])));
    eq(quantile([1, 2, 3, 4, 5], 0.5), 3); eq(quantile([0, 10], 0.25), 2.5);
  }],

  ["computeIndex gives each provider one vote", () => {
    const obs = [
      ...Array.from({ length: 50 }, () => ({ provider: "market", gpu: "H100_SXM", price: 1.5 })),
      { provider: "cloudA", gpu: "H100_SXM", price: 2.5 },
      { provider: "cloudB", gpu: "H100_SXM", price: 2.7 },
    ];
    const [row] = computeIndex(obs);
    eq(row.gpu, "H100_SXM"); eq(row.providers, 3); eq(row.index, 2.5); eq(row.offers, 52); eq(row.min, 1.5); eq(row.max, 2.7);
  }],

  ["computeIndex drops outliers, zero prices and unknown GPUs", () => {
    const rows = computeIndex([
      { provider: "p", gpu: "RTX4090", price: 0.3 }, { provider: "p", gpu: "RTX4090", price: 0.32 },
      { provider: "p", gpu: "RTX4090", price: 0.34 }, { provider: "p", gpu: "RTX4090", price: 9.99 },
      { provider: "p", gpu: "RTX4090", price: 0 }, { provider: "p", gpu: null, price: 1 }, { provider: "p", gpu: "NOPE", price: 1 },
    ]);
    eq(rows.length, 1); eq(rows[0].max, 0.34); eq(rows[0].offers, 3); eq(rows[0].index, 0.32);
  }],

  ["computeIndex orders rows like the catalog", () => {
    const rows = computeIndex([{ provider: "p", gpu: "RTX3090", price: 0.2 }, { provider: "p", gpu: "B200", price: 5 }]);
    eq(rows.map((r) => r.gpu), ["B200", "RTX3090"]);
  }],

  ["smooth takes each provider's median over the last hour", () => {
    const at = 10 * 3_600_000, m = 60_000;
    const rows = computeIndex([{ provider: "a", gpu: "H200", price: 4 }, { provider: "b", gpu: "H200", price: 9 }]);
    const history = [
      { gpu: "H200", ts: at - 5 * m, raw: { a: 4, b: 6 } },
      { gpu: "H200", ts: at - 10 * m, raw: { a: 4, b: 6 } },
      { gpu: "H200", ts: at - 2 * SMOOTH_MS, raw: { a: 100, b: 100 } }, // too old
    ];
    const [r] = smooth(rows, history, at);
    eq(r.byProvider, { a: 4, b: 6 }, "b's one-off 9 is outvoted by its last hour");
    eq(r.rawByProvider, { a: 4, b: 9 });
    eq(r.index, 5); eq(r.providers, 2);
  }],

  ["smooth keeps a provider that blinks out for one run, drops it after an hour", () => {
    const at = 10 * 3_600_000, m = 60_000;
    const rows = computeIndex([{ provider: "a", gpu: "A100_SXM", price: 1.5 }, { provider: "b", gpu: "A100_SXM", price: 3.2 }]);
    const [r] = smooth(rows, [{ gpu: "A100_SXM", ts: at - 5 * m, raw: { a: 1.5, b: 3.2, c: 0.9 } }], at);
    eq(r.byProvider, { a: 1.5, b: 3.2, c: 0.9 }); eq(r.index, 1.5);
    ok(r.min <= 0.9 && r.max >= 3.2, "min/max cover the held price");
    const [gone] = smooth(rows, [{ gpu: "A100_SXM", ts: at - SMOOTH_MS - m, raw: { c: 0.9 } }], at);
    eq(Object.keys(gone.byProvider), ["a", "b"]);
  }],

  ["method v4: a provider with no data keeps its last smoothed price for 24 hours, marked as held", () => {
    const H = 3_600_000, m = 60_000, at = 100 * H;
    // The A100 SXM case of 5 Dec 2026: c lists the GPU on and off; a and b are always there.
    const rows = computeIndex([{ provider: "a", gpu: "A100_SXM", price: 1.49 }, { provider: "b", gpu: "A100_SXM", price: 3.2652 }]);
    const last = at - 2 * H; // c's last run with data; its last hour: 0.87, 0.87, 0.9
    const history = [
      { gpu: "A100_SXM", ts: last, raw: { a: 1.49, b: 3.2652, c: 0.9 } },
      { gpu: "A100_SXM", ts: last - 5 * m, raw: { a: 1.49, b: 3.2652, c: 0.87 } },
      { gpu: "A100_SXM", ts: last - 10 * m, raw: { a: 1.49, b: 3.2652, c: 0.87 } },
      { gpu: "A100_SXM", ts: last - 90 * m, raw: { c: 5 } },   // more than an hour before c's last run: not in its price
      { gpu: "A100_SXM", ts: at - 5 * m, raw: { a: 1.49, b: 3.2652 } },
      { gpu: "L40S", ts: last, raw: { c: 7 } },                // another GPU: not this one's business
    ];
    const [v3] = smooth(rows, history, at);
    eq([v3.index, v3.byProvider, v3.held], [2.3776, { a: 1.49, b: 3.2652 }, undefined], "without hold: the median of two, the +59.6% jump");
    const [r] = smooth(rows, history, at, HOLD_MS);
    eq([r.index, r.providers, r.byProvider], [1.49, 3, { a: 1.49, b: 3.2652, c: 0.87 }], "with hold: c's last smoothed price stays, the index does not move");
    eq(r.held, [{ provider: "c", price: 0.87, since: last }]);
    eq(r.rawByProvider, { a: 1.49, b: 3.2652 }, "the raw run still shows that c had no data");
    eq([r.min, r.max], [0.87, 3.2652]);
    const [edge] = smooth(rows, history.map((h) => ({ ...h, ts: h.ts - (HOLD_MS - 2 * H) })), at, HOLD_MS);
    eq(edge.held?.[0]?.since, at - HOLD_MS, "exactly 24 hours: still held");
    const [gone] = smooth(rows, history.map((h) => ({ ...h, ts: h.ts - (HOLD_MS - 2 * H) - m })), at, HOLD_MS);
    eq([gone.index, gone.held, Object.keys(gone.byProvider)], [2.3776, undefined, ["a", "b"]], "a minute past 24 hours: c drops out");
    // A held price that sits far from the others is left out like any other (step 4), and is then not reported as held.
    const three = computeIndex([{ provider: "a", gpu: "B300", price: 9 }, { provider: "b", gpu: "B300", price: 16 }]);
    const [x] = smooth(three, [{ gpu: "B300", ts: at - 3 * H, raw: { c: 0.34 } }], at, HOLD_MS);
    eq([x.index, x.excluded, x.held], [12.5, [{ provider: "c", price: 0.34 }], undefined]);
    // A GPU nobody lists in this run gets no row: a held price alone does not make an index.
    eq(smooth(rows, [{ gpu: "H200", ts: at - 3 * H, raw: { c: 4 } }], at, HOLD_MS).length, 1);
  }],
  ["method v4: a run is recomputed from raw runs alone, with the method it names", () => {
    const H = 3_600_000, at = 200 * H;
    const run = (ts, method, obs) => rawRecord(ts, method, obs.map(([provider, price]) => ({ provider, gpu: "A100_SXM", price })));
    const earlier = [run(at - 3 * H, 4, [["a", 1.49], ["b", 3.2652], ["c", 0.87]]), run(at - 30 * H, 4, [["d", 99]])];
    const now = [["a", 1.49], ["b", 3.2652]];
    eq([lookback(3), lookback(4)], [SMOOTH_MS, HOLD_MS + SMOOTH_MS]);
    const [v4] = recompute(run(at, 4, now), earlier);
    eq([v4.index, v4.held], [1.49, [{ provider: "c", price: 0.87, since: at - 3 * H }]], "v4 run: the held price is found in the raw runs; a run 30 hours old is ignored");
    const [v3] = recompute(run(at, 3, now), earlier);
    eq([v3.index, v3.held], [2.3776, undefined], "a run made with v3 is still recomputed the v3 way");
  }],
  ["smooth with no history equals the raw run", () => {
    const rows = computeIndex([{ provider: "a", gpu: "L40S", price: 1 }, { provider: "b", gpu: "L40S", price: 2 }]);
    const [r] = smooth(rows, [], 1);
    eq([r.index, r.byProvider], [rows[0].index, rows[0].byProvider]);
  }],

  ["smoothRun reads raw_provider, or by_provider for points stored before v2", async () => {
    const at = 10 * 3_600_000;
    const db = stubDb({ all: [
      { gpu: "L40S", ts: at - 300_000, by_provider: '{"a":9}', raw_provider: '{"a":2}' },
      { gpu: "L40S", ts: at - 600_000, by_provider: '{"a":2}', raw_provider: null },
    ] });
    const run = await smoothRun(db, { at, providers: [], rows: computeIndex([{ provider: "a", gpu: "L40S", price: 9 }]) });
    eq(run.rows[0].index, 2);
  }],

  ["vast.parse reads the live fixture", () => {
    const obs = vast.parse(vastFx);
    ok(obs.length > 20, `only ${obs.length} offers`);
    ok(obs.every((o) => o.price > 0 && o.price < 50), "price out of range");
    ok(obs.some((o) => o.gpu === "H100_SXM"), "no H100_SXM");
    eq(vast.parse({}), []);
    eq(vast.parse({ offers: [{ gpu_name: "RTX 4090", num_gpus: 2, dph_base: 0.8, gpu_ram: 24564 }] })[0].price, 0.4, "per-GPU price");
  }],

  ["runpod.parse reads the live fixture", () => {
    const obs = runpod.parse(runpodFx);
    const h100 = obs.find((o) => o.gpu === "H100_SXM");
    ok(h100 && h100.price > 0, "no H100_SXM");
    eq(obs.filter((o) => o.gpu === "RTX3090").length, 1, "3090 Ti must not count as 3090");
    eq(runpod.parse({ data: { gpuTypes: [{ displayName: "B200", memoryInGb: 180, securePrice: 0, communityPrice: 5.98 }] } })[0].price, 5.98, "community fallback");
    eq(runpod.parse({ data: { gpuTypes: [{ displayName: "B200", securePrice: 0, communityPrice: 0 }] } }), []);
  }],

  ["akash.parse reads the live fixture", () => {
    const obs = akash.parse(akashFx);
    ok(obs.some((o) => o.gpu === "H100_SXM"), "no H100_SXM");
    ok(obs.some((o) => o.gpu === "A100_40G"), "a100 40Gi not mapped to A100_40G");
    ok(obs.every((o) => o.price > 0), "zero price kept");
  }],

  ["lium.parse reads the live fixture and skips spot nodes", () => {
    const obs = lium.parse(liumFx);
    ok(obs.length > 50, `only ${obs.length} nodes`);
    ok(obs.every((o) => o.provider === "lium" && o.price > 0), "bad observation");
    ok(obs.some((o) => o.gpu === "RTX5090"), "no RTX5090");
    const secure = liumFx.nodes.filter((n) => n.tier !== "spot" && n.price_per_gpu_hour > 0).length;
    eq(obs.length, secure, "spot nodes must be skipped");
    eq(lium.parse({ nodes: [{ gpu_model: "L40S", gpu_memory_gb: 48, price_per_gpu_hour: 0.9, tier: "spot" }] }), []);
    eq(lium.parse({ nodes: [{ gpu_model: "L40S", gpu_memory_gb: 48, price_per_gpu_hour: 0.9, tier: "secure", available_gpu_count: 4 }] })[0].count, 4);
  }],

  ["availability: sources report free GPUs, index sums them", () => {
    const l = lium.parse({ nodes: [
      { gpu_model: "RTX 4090", gpu_memory_gb: 24, price_per_gpu_hour: 0.4, tier: "secure", gpu_count: 8, available_gpu_count: 3, available_now: true },
      { gpu_model: "RTX 4090", gpu_memory_gb: 24, price_per_gpu_hour: 0.42, tier: "secure", gpu_count: 4, available_gpu_count: 4, available_now: false },
    ] });
    eq(l.map((o) => [o.count, o.available]), [[8, 3], [4, 0]], "lium listed/available");
    const a = akash.parse({ models: [{ model: "rtx4090", ram: "24Gi", interface: "PCIe", price: { med: 0.35 }, availability: { total: 10, available: 6 } }] });
    eq([a[0].count, a[0].available], [10, 6], "akash listed/available");
    const [row] = computeIndex([...l, ...a]);
    eq(row.offers, 22); eq(row.available, 9);
    eq(computeIndex([{ provider: "p", gpu: "L40S", price: 1 }])[0].available, null, "unknown availability stays null");
    ok(lium.parse(liumFx).every((o) => o.available >= 0 && o.available <= o.count), "fixture availability within listed");
  }],

  ["only permitted providers are enabled", () => {
    eq(ADAPTERS.map((a) => a.id).sort(), ["akash", "lium", "nosana", "spheron"]);
  }],

  ["collect isolates a failing provider", async () => {
    const good = { id: "good", name: "Good", fetchObservations: async () => [{ provider: "good", gpu: "L40S", price: 0.9 }] };
    const bad = { id: "bad", name: "Bad", fetchObservations: async () => { throw new Error("boom"); } };
    const run = await collect(fetch, [good, bad]);
    eq(run.rows.length, 1);
    eq(run.providers.map((p) => [p.id, p.ok]), [["good", true], ["bad", false]]);
    eq(run.providers[1].error, "boom");
  }],

  ["collect end-to-end on fixtures", async () => {
    const fakeFetch = async (url) => {
      if (url.includes("vast") || url.includes("runpod")) throw new Error("disabled provider was called: " + url);
      return new Response(JSON.stringify(url.includes("lium") ? liumFx : akashFx), { status: 200 });
    };
    const run = await collect(fakeFetch);
    ok(run.providers.every((p) => p.ok), JSON.stringify(run.providers));
    ok(run.rows.length >= 8, `only ${run.rows.length} GPUs`);
    const r5090 = run.rows.find((r) => r.gpu === "RTX5090");
    ok(r5090 && r5090.providers === 2, "RTX5090 should have both providers");
    ok(run.rows.every((r) => r.index > 0.05 && r.index < 30), "implausible index value");
  }],

  ["store writes one statement per GPU plus run, the hourly average and cleanup", async () => {
    const db = stubDb();
    await store(db, { at: 1, providers: [], rows: computeIndex([{ provider: "p", gpu: "L40S", price: 1 }, { provider: "p", gpu: "A40", price: 0.5 }]) });
    eq(db.calls.batch, 1 + 2 + 1 + 2);
  }],

  ["API routes", async () => {
    const env = { DB: stubDb() };
    const get = (p, init) => handle(new Request("https://x.test" + p, init), env);
    eq((await get("/health")).status, 200);
    const g = await get("/v1/gpus"); eq(g.status, 200); eq((await g.json()).gpus.length, GPUS.length);
    eq((await get("/v1/index")).status, 503, "empty db");
    eq((await get("/v1/history/NOPE")).status, 404);
    eq((await get("/v1/history/H100_SXM?range=1y")).status, 400);
    eq((await get("/v1/history/H100_SXM?range=24h")).status, 200);
    eq((await get("/v1/index", { method: "POST" })).status, 405);
    eq((await get("/v1/nope")).status, 404);
    eq((await get("/", { method: "OPTIONS" })).status, 204);
    eq((await handle(new Request("https://x.test/v1/gpus"), env)).headers.get("access-control-allow-origin"), "*");
  }],

  ["toCandles builds OHLC buckets", () => {
    const pts = [[0, 2], [100, 3], [200, 1], [300, 2.5], [1000, 4], [1500, 5]];
    eq(toCandles(pts, 1000), [[0, 2, 3, 1, 2.5, 4], [1000, 4, 5, 4, 5, 2]]);
    eq(toCandles([], 1000), []);
  }],

  ["API candles validates input", async () => {
    const env = { DB: stubDb({ all: [{ ts: 1, idx: 2 }] }) };
    const get = (p) => handle(new Request("https://x.test" + p), env);
    eq((await get("/v1/candles/NOPE")).status, 404);
    eq((await get("/v1/candles/H100_SXM?interval=2m")).status, 400);
    const r = await get("/v1/candles/H100_SXM?interval=1h");
    eq(r.status, 200); eq((await r.json()).candles.length, 1);
  }],

  ["decodeSwap reads a real Uniswap v4 Swap log", () => {
    // amount0 = -0.0132 ETH (paid), amount1 = +XFLOP, sqrtPriceX96 for ~7.152e-9 ETH per XFLOP
    const word = (v) => (v < 0n ? (1n << 256n) + v : v).toString(16).padStart(64, "0");
    const sqrtP = BigInt(Math.round(Math.sqrt(1 / 7.152e-9) * 2 ** 96));
    const log = { blockNumber: "0x10", logIndex: "0x2", data: "0x" + word(-13216730304093647n) + word(1847000000000000000000000n) + word(sqrtP) + word(1n) + word(0n) + word(0n) };
    const s = decodeSwap(log);
    eq([s.block, s.logIndex, s.side], [16, 2, "buy"]);
    ok(Math.abs(s.priceEth / 7.152e-9 - 1) < 1e-6, "price " + s.priceEth);
    ok(Math.abs(s.eth - 0.013216730304093647) < 1e-12, "eth " + s.eth);
  }],

  ["token routes: chain candles and DexScreener stats", async () => {
    const calls = [];
    const fake = async (u) => {
      calls.push(u);
      if (u.includes("geckoterminal")) return new Response(JSON.stringify({ data: { attributes: { ohlcv_list: [[200, 2, 3, 1, 2.5, 10], [100, 1, 2, 0.5, 2, 5]] } } }));
      return new Response(JSON.stringify({ pairs: [{ priceUsd: "0.000008", priceNative: "0.000000004", marketCap: 8000, liquidity: { usd: 7000 }, volume: { h24: 9000 }, priceChange: { h24: 12.5 }, txns: { h24: { buys: 120, sells: 60 } } }] }));
    };
    const env = { DB: stubDb({ all: [{ ts: 0, price_eth: 1e-9, eth: 0.1 }, { ts: 1000, price_eth: 2e-9, eth: 0.2 }] }) };
    const fake2 = async (u) => u.includes("dexscreener") ? new Response(JSON.stringify({ pairs: [{ priceUsd: "0.000006", priceNative: "0.000000002" }] })) : fake(u);
    const o = await (await handle(new Request("https://x.test/v1/token/ohlcv?tf=1h"), env, fake2)).json();
    eq(o.candles.length, 1); eq(o.candles[0][1], 1e-9 * 3000, "open in USD (eth 3000)"); eq(o.candles[0][4], 2e-9 * 3000, "close in USD");
    eq(Math.round(o.candles[0][5]), 900, "volume USD");
    eq((await handle(new Request("https://x.test/v1/token/ohlcv?tf=2m"), env, fake2)).status, 400);
    const s = await (await handle(new Request("https://x.test/v1/token/stats"), env, fake)).json();
    eq([s.priceUsd, s.marketCap, s.liquidityUsd, s.change.h24, s.txns24h.buys, s.source], [0.000008, 8000, 7000, 12.5, 120, "dexscreener"]);
  }],

  ["ETH/USD from the on-chain ETH/USDG pool; token stats from our own data", async () => {
    const word = (usd, hi = 0n) => "0x" + ((hi << 160n) | BigInt(Math.round(Math.sqrt(usd * 1e-12) * 2 ** 96))).toString(16).padStart(64, "0");
    ok(Math.abs(ethUsdFromSlot0(word(2000)) - 2000) < 0.02, "sqrtPriceX96 -> USD per ETH");
    ok(Math.abs(ethUsdFromSlot0(word(1293.14, 0xabcdefn)) - 1293.14) < 0.02, "tick and fee bits above the price are ignored");
    eq([ethUsdFromSlot0(word(3)), ethUsdFromSlot0(word(5_000_000)), ethUsdFromSlot0("0x" + "0".repeat(64))], [null, null, null], "a price outside the band is refused");
    const chain = async () => new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: word(2000) }));
    ok(Math.abs((await ethUsdOnChain(chain)) - 2000) < 0.02);
    eq(await ethUsdOnChain(async () => new Response("no", { status: 500 })), null, "RPC down: null, not a throw");
    const db = { prepare: (sql) => ({ bind() { return this; }, first: async () =>
      sql.includes("MIN(ts)") ? { ts: 1000 } : sql.includes("SUM(eth)") ? { eth: 10, buys: 7, sells: 3 }
      : sql.includes("'supply'") ? { v: JSON.stringify({ total: 979_000_000 }) }
      : sql.includes("ts <= ?") ? { price_eth: 2e-8 } : { price_eth: 2.5e-8, ts: 5 } }) };
    const o = await ownStats(db, chain, 1e12);
    eq(o.changeIn, "ETH");
    eq([o.source, o.priceNative, o.liquidityUsd, o.txns24h, o.change.h24, o.pairCreatedAt], ["flopx-chain", 2.5e-8, null, { buys: 7, sells: 3 }, 25, 1000]);
    ok(Math.abs(o.priceUsd - 5e-5) < 1e-9 && Math.abs(o.volume24h - 20000) < 1 && Math.abs(o.marketCap - 48950) < 2, "price, 24h volume and market cap in USD");
    // both market-data sites refuse, the chain answers: stats still come, from our own data
    const mixed = async (u, init) => String(u).includes("dexscreener") || String(u).includes("geckoterminal") ? new Response("no", { status: 429 }) : chain(u, init);
    const safe = await tokenStatsSafe({ prepare: (sql) => ({ ...db.prepare(sql), first: async () => (sql.includes("token_stats") ? null : db.prepare(sql).first()), run: async () => ({}) }) }, mixed, 1e12);
    eq([safe.source, safe.stale], ["flopx-chain", undefined]);
  }],

  ["price badge: readable SVG, safe text, no price when there is none", () => {
    eq([badgePrice(2.7), badgePrice(0.168), badgePrice(0.4), badgePrice(12.7378)], ["$2.70/h", "$0.168/h", "$0.40/h", "$12.74/h"]);
    eq([badgeGpu("/badge/H100_SXM.svg"), badgeGpu("/badge/h200.svg"), badgeGpu("/badge/../x.svg"), badgeGpu("/badge/H100_SXM")], ["H100_SXM", "H200", null, null]);
    const s = badgeSvg({ label: "H100 SXM", price: 2.7, change24h: -1.26 });
    ok(s.startsWith("<svg ") && s.includes("FLOPX · H100 SXM") && s.includes("$2.70/h") && s.includes("▼ 1.3%"), "label, price and 24h change");
    ok(!badgeSvg({ label: "H100 SXM", price: 2.7, change24h: 0.01 }).includes("%"), "a flat day shows no change");
    const none = badgeSvg({ label: "B300", price: null }, { theme: "dark" });
    ok(none.includes("no price") && !none.includes("$"), "no fresh price is said, not faked");
    ok(!badgeSvg({ label: '<script>"x"' }).includes("<script>"), "the label is escaped");
    const w = Number(/width="([0-9]+)"/.exec(s)[1]);
    ok(w > 200 && w < 340, "width follows the text");
  }],

  ["price badge with a quote: says below, at or above the index, and never hides above", async () => {
    eq([againstIndex(3.7, 4.846)?.text, againstIndex(2.79, 2.8)?.text, againstIndex(0.66, 0.4)?.text, againstIndex(3.4, 0.4)?.text, againstIndex(0.00001, 2)?.text], ["24% below index", "at the index", "65% above index", "8x the index", "99% below index"]);
    eq([againstIndex(3, 0), againstIndex(3, null)], [null, null]);
    eq([quotedPrice(null), quotedPrice("3.70"), quotedPrice("0"), quotedPrice("-1"), quotedPrice("1e9"), quotedPrice("<b>"), quotedPrice("")], [undefined, 3.7, null, null, null, null, null]);
    const low = badgeSvg({ label: "H200 SXM", price: 4.846, change24h: 5 }, { quote: 3.7 });
    ok(low.includes("$3.70/h") && low.includes("24% below index") && low.includes("#d2f53c") && !low.includes("▲"), "the quote and its place, no 24h change");
    const high = badgeSvg({ label: "RTX 4090", price: 0.4 }, { quote: 0.66 });
    ok(high.includes("65% above index") && !high.includes("#d2f53c"), "above the index is not painted as good");
    ok(badgeSvg({ label: "H100 NVL", price: null }, { quote: 3 }).includes("no index now"), "no index: no claim");
    ok(badgeSvg({ label: "H200 SXM", price: 4.8 }, { quote: null }).includes("price not valid"));
    const bad = await handle(new Request("https://flopx.xyz/badge/H200.svg?price=abc"), /** @type {any} */ ({ DB: null }));
    eq([bad.status, bad.headers.get("content-type")], [400, "image/svg+xml; charset=utf-8"]);
  }],

  ["burns made as payment: exact total, value versus credit, newest first", () => {
    const rows = [
      { tx: "0xa", payer: "0x1", amount: "2373000000000000000000", usd_micro: 105040, block: 5, at: 2000 },
      { tx: "0xb", payer: "0x1", amount: "1000000000000000000000000", usd_micro: 40_000_000, block: 9, at: 3000 },
      { tx: "0xc", payer: "0x2", amount: "500000000000000000", usd_micro: 20, block: 1, at: 1000 },
    ];
    const s = burnSummary(rows, 2);
    eq([s.burns, s.burnedXflop, s.creditUsd, s.payers, s.last], [3, 1002373.5, 40.10506, 2, new Date(3000).toISOString()]);
    ok(Math.abs(s.valueUsd - 30.078795) < 1e-6, "value is the credit without the 25% bonus");
    eq(s.recent.map((r) => r.tx), ["0xb", "0xa"], "newest first, capped");
    eq([s.recent[1].xflop, s.recent[1].valueUsd, s.recent[1].creditUsd], [2373, 0.07878, 0.10504]);
    eq(burnSummary([]), { burns: 0, burnedXflop: 0, valueUsd: 0, creditUsd: 0, payers: 0, last: null, recent: [] });
  }],

  ["token stats: second source when the first refuses, last good copy when both fail", async () => {
    const pool = { data: { attributes: { base_token_price_usd: "0.0000344", base_token_price_native_currency: "0.0000000267", fdv_usd: "34406.4", reserve_in_usd: "15146.3",
      volume_usd: { h24: "19536.7" }, price_change_percentage: { h24: "37.94" }, transactions: { h24: { buys: 163, sells: 81 } }, pool_created_at: "2026-12-02T07:52:18Z" } } };
    eq(parseGeckoPool(pool).marketCap, 34406.4);
    const refused = async (u) => u.includes("dexscreener") ? new Response("no", { status: 429 }) : new Response(JSON.stringify(pool));
    const g = await tokenStats(refused);
    eq([g.source, g.priceUsd, g.priceNative, g.liquidityUsd, g.volume24h, g.change.h24, g.txns24h.sells], ["geckoterminal", 0.0000344, 0.0000000267, 15146.3, 19536.7, 37.94, 81]);
    const down = async () => new Response("no", { status: 500 });
    const saved = JSON.stringify({ priceUsd: 0.00003, priceNative: 0.00000002, source: "dexscreener" });
    const db = (row) => ({ prepare: () => ({ bind() { return this; }, first: async () => row, run: async () => ({}) }) });
    const stale = await tokenStatsSafe(db({ v: saved, ts: 1000 }), down, 1000 + 3_600_000);
    eq([stale.priceUsd, stale.stale, stale.asOf], [0.00003, true, 1000]);
    eq(await tokenStatsSafe(db({ v: saved, ts: 1000 }), down, 1000 + STATS_MAX_AGE + 1), null, "too old to stand in");
    eq(await tokenStatsSafe(db(null), down, 5), null);
    const live = await tokenStatsSafe(db(null), refused, 7);
    eq([live.source, live.asOf, live.stale], ["geckoterminal", 7, undefined]);
  }],

  ["API /v1/index shapes the latest run", async () => {
    const row = { gpu: "H100_SXM", ts: 5, idx: 2, min: 1.5, max: 3, providers: 3, offers: 40, by_provider: '{"vast":1.9}' };
    const env = { DB: stubDb({ first: { ts: 5, method: 1, providers: "[]" }, all: [row] }) };
    const body = await (await handle(new Request("https://x.test/v1/index"), env)).json();
    eq(body.gpus[0].label, "H100 SXM"); eq(body.gpus[0].byProvider, { vast: 1.9 }); eq(body.headline, "H100_SXM");
  }],

  ["fit: memory sizing and cheapest setups", () => {
    const r = requiredGb(MODEL_BY_ID["llama-3.1-70b"], { quant: "fp16", ctx: 8192 });
    eq(r.weights, 141.2); ok(r.kv > 2 && r.kv < 3, "kv " + r.kv); ok(r.total > 155 && r.total < 160, "total " + r.total);
    eq(requiredGb(MODEL_BY_ID["llama-3.1-70b"], { quant: "int4" }).weights, 35.3);
    const rows = [
      { gpu: "H100_SXM", label: "H100", vram: 80, index: 2.5, available: 8 },
      { gpu: "A100_80", label: "A100", vram: 80, index: 1.2, available: 0 },
      { gpu: "H200", label: "H200", vram: 141, index: 3.5, available: null },
      { gpu: "RTX_4090", label: "4090", vram: 24, index: 0.4, available: 20 },
    ];
    const s = fit(rows, 157);
    eq(s.map((x) => [x.gpu, x.count]), [["RTX_4090", 8], ["H200", 2], ["H100_SXM", 4], ["A100_80", 4]]);
    eq(s[0].perHour, 3.2); eq(s[3].rentableNow, false); eq(s[1].rentableNow, null);
    eq(fit(rows, 5000), []);
  }],

  ["API /v1/fit validates input", async () => {
    const row = { gpu: "H100_SXM", ts: 5, idx: 2, min: 1.5, max: 3, providers: 1, offers: 4, available: 3, by_provider: "{}" };
    const env = { DB: stubDb({ first: { ts: 5, method: 1, providers: "[]" }, all: [row] }) };
    const get = (p) => handle(new Request("https://x.test" + p), env);
    eq((await get("/v1/fit?model=nope")).status, 400);
    eq((await get("/v1/fit?model=llama-3.1-8b&quant=fp3")).status, 400);
    eq((await get("/v1/fit?gb=-1")).status, 400);
    const b = await (await get("/v1/fit?model=llama-3.1-8b")).json();
    eq(b.setups[0].gpu, "H100_SXM"); eq(b.setups[0].count, 1); eq(b.quant, "fp16");
    eq((await (await get("/v1/models")).json()).models.length, 10);
  }],

  ["oracle: encoding and push policy", () => {
    eq(gpuId("H100_SXM"), "0x483130305f53584d" + "0".repeat(48)); eq(gpuName(gpuId("RTX4090")), "RTX4090");
    const t = 1_800_000_000_000;
    const [a, b] = toPrices([{ gpu: "H100_SXM", index: 2.5612, min: 2.5, max: 2.8, providers: 2, available: 6 }, { gpu: "RTX4090", index: 0.39, providers: 1, available: null }], t);
    eq([String(a.price.price), a.price.updatedAt, b.price.available, String(b.price.min)], ["2561200", 1_800_000_000, UNKNOWN, "390000"]);
    const on = new Map([[a.id, { price: 2561200n, updatedAt: 1_800_000_000 - 300 }]]);
    eq(toPush([a], on).length, 0, "small move, within heartbeat");
    eq(toPush([b], on).length, 1, "new gpu");
    eq(toPush([{ ...a, price: { ...a.price, price: 2600000n } }], on).length, 0, "1.5% move stays under the 2% threshold");
    eq(toPush([{ ...a, price: { ...a.price, price: 2620000n } }], on).length, 1, "2.3% move");
    eq(toPush([{ ...a, price: { ...a.price, updatedAt: 1_800_000_000 - 300 + 3600 } }], on).length, 1, "heartbeat");
    eq(toPush([{ ...a, price: { ...a.price, updatedAt: 1 } }], on).length, 0, "older than on-chain");
  }],

  ["spheron adapter: per-GPU price, dedicated only, availability", () => {
    const fx = { data: [
      { displayName: "H100 SXM5", gpuModel: "H100_SXM5", offers: [
        { instanceType: "DEDICATED", gpuCount: 8, price: 47.32, available: true, gpu_memory: 80, clusters: ["Finland 3"] },
        { instanceType: "SPOT", gpuCount: 1, price: 2.79, available: true, gpu_memory: 80 },
        { instanceType: "DEDICATED", gpuCount: 1, price: 6.7, available: false, gpu_memory: 80 },
        { instanceType: "DEDICATED", gpuCount: 0, price: 3, available: true }] },
      { displayName: "GH200 PCIe", gpuModel: "GH200_PCIE", offers: [{ instanceType: "DEDICATED", gpuCount: 1, price: 2.7, available: true, gpu_memory: 96 }] },
    ] };
    eq(spheron.parse(fx).map((o) => [o.gpu, o.price, o.count, o.available, o.region ?? null]),
      [["H100_SXM", 5.915, 8, 8, "Finland 3"], ["H100_SXM", 6.7, 1, 0, null], [null, 2.7, 1, 1, null]]);
    eq(spheron.parse({}), []);
  }],
  ["nosana adapter: fee, bundles, skips", () => {
    const o = nosana.parse(nosanaFx);
    ok(o.every((x) => x.provider === "nosana" && x.gpu && x.price > 0), "shape");
    eq(o.filter((x) => x.gpu === "H100_SXM" || x.gpu === "H100_PCIE").length, 0, "bare H100 skipped");
    const g = (id) => o.filter((x) => x.gpu === id).map((x) => Math.round(x.price * 1e4) / 1e4).sort();
    eq(g("RTX4090"), [0.385, 0.4, 0.4], "reward + 10% fee, TEE skipped, host-named market kept");
    eq(g("RTX_PRO_6000"), [2.2], "6x bundle priced per GPU");
    eq(g("RTX6000_ADA"), [0.7]);
    eq(nosana.parse({}), []);
  }],

  ["24h change is only reported for the same set of sources", async () => {
    eq(sourceKey(JSON.stringify({ lium: 1, akash: 2 })), "akash,lium"); eq(sourceKey(null), "");
    const now = { gpu: "H100_SXM", ts: 5, idx: 2.2, min: 2, max: 3, providers: 2, offers: 9, by_provider: JSON.stringify({ akash: 2, lium: 2.4 }) };
    const mk = (agoRow) => {
      const db = { prepare(sql) { const st = { bind() { return st; },
        first: async () => (sql.includes("ts <= ?") ? { ts: 1 } : { ts: 5, method: 1, providers: "[]" }),
        all: async () => ({ results: sql.includes("by_provider FROM") ? [agoRow] : [now] }) }; return st; } };
      return handle(new Request("https://x.test/v1/index"), { DB: db }).then((r) => r.json());
    };
    const same = await mk({ gpu: "H100_SXM", idx: 2, by_provider: JSON.stringify({ lium: 1, akash: 2 }) });
    eq([same.gpus[0].change24h, same.gpus[0].sourcesChanged24h], [10, false]);
    const added = await mk({ gpu: "H100_SXM", idx: 2, by_provider: JSON.stringify({ akash: 2 }) });
    eq([added.gpus[0].change24h, added.gpus[0].sourcesChanged24h], [null, true]);
  }],
];

/** In-memory stand-in for the two auth tables, enough for src/access.js. */
function authDb() {
  const nonces = new Map(), keys = new Map();
  const st = (sql, args = []) => ({
    bind(...a) { return st(sql, a); },
    async first() {
      if (sql.includes("FROM auth_nonces")) return nonces.get(args[0]) ?? null;
      if (sql.includes("FROM api_keys WHERE hash")) return [...keys.values()].find((k) => k.hash === args[0]) ?? null;
      return null;
    },
    async run() {
      if (sql.startsWith("INSERT INTO auth_nonces")) nonces.set(args[0], { address: args[1], created: args[2] });
      else if (sql.startsWith("DELETE FROM auth_nonces WHERE nonce")) nonces.delete(args[0]);
      else if (sql.startsWith("INSERT INTO api_keys")) keys.set(args[1], { hash: args[0], address: args[1], tier: args[2], balance: args[3], checked: args[4] });
      return {};
    },
  });
  return { nonces, keys, prepare: (sql) => st(sql), async batch(list) { for (const x of list) await x.run(); return []; } };
}
const balanceRpc = (tokens) => async () => new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: "0x" + (BigInt(tokens) * 10n ** 18n).toString(16) }));

tests.push(
  ["Ask FLOPX sends live index data to DeepSeek and returns its answer", async () => {
    const idx = { updatedAt: "2026-12-03T16:45:00.000Z", gpus: [
      { gpu: "H100_SXM", label: "H100 SXM", vram: 80, index: 2.66, min: 2.56, max: 2.75, offers: 58, available: 6, byProvider: { akash: 2.56, lium: 2.75 }, change24h: -2.39 },
      { gpu: "RTX3090", label: "RTX 3090", vram: 24, index: 0.17, min: 0.14, max: 0.3, offers: 53, available: 40, byProvider: { akash: 0.14 }, change24h: null },
    ] };
    const ctx = buildContext(idx, quantumTable(null, idx.gpus[0]));
    ok(ctx.includes("H100 SXM (80 GB): index $2.66/h") && ctx.includes("6 of 58 rentable now") && ctx.includes("24h -2.39%"), "index in context");
    ok(ctx.includes("Llama 3.1 8B fp16") && ctx.includes("1x RTX 3090 $0.17/h"), "model fit in context");
    ok(ctx.includes("IonQ Forte via AWS Braket: $7000/hour"), "quantum in context");
    let sent;
    const fake = async (url, init) => { sent = { url, init, body: JSON.parse(init.body) }; return new Response(JSON.stringify({ choices: [{ message: { content: " Rent 1x RTX 3090 at $0.17/h. " } }] })); };
    const r = await ask(fake, { key: "sk-test" }, "cheapest for llama 8b?", idx, null);
    eq([sent.url, sent.init.headers.authorization, sent.body.model, sent.body.messages[1].content], [DEEPSEEK_URL, "Bearer sk-test", "deepseek-chat", "cheapest for llama 8b?"]);
    ok(sent.body.messages[0].content.includes("Answer ONLY from the DATA block"), "grounding rules");
    eq([r.answer, r.pricesAt], ["Rent 1x RTX 3090 at $0.17/h.", "2026-12-03T16:45:00.000Z"]);
    let failed = false;
    try { await ask(async () => new Response("no", { status: 401 }), { key: "x" }, "q", idx, null); } catch { failed = true; }
    ok(failed, "HTTP errors throw");
    eq(cleanQuestion("  hi there " + "x".repeat(600)).length, 500);
  }],
  ["Ask FLOPX counts questions per caller per day", async () => {
    const rows = new Map();
    const db = { prepare: () => ({ bind: (id, day) => ({ first: async () => { const k = id + day; rows.set(k, (rows.get(k) ?? 0) + 1); return { n: rows.get(k) }; } }) }) };
    const t0 = Date.parse("2026-12-03T10:00:00Z");
    eq([await takeQuota(db, "ip:1", 2, t0), await takeQuota(db, "ip:1", 2, t0), await takeQuota(db, "ip:1", 2, t0)], [1, 0, -1]);
    eq(await takeQuota(db, "ip:1", 2, t0 + 86_400_000), 1, "new day resets");
    eq(await takeQuota(db, "ip:2", 2, t0), 1, "per caller");
  }],
  ["/v1/ask says when it is switched off", async () => {
    const env = { DB: { prepare: () => ({ bind: () => ({ first: async () => null }), first: async () => null }) } };
    const r = await handle(new Request("https://flopx.xyz/v1/ask", { method: "POST", body: "{}", headers: { "sec-fetch-site": "same-origin" } }), env);
    eq(r.status, 503);
    const g = await (await handle(new Request("https://flopx.xyz/v1/ask", { headers: { "sec-fetch-site": "same-origin" } }), env)).json();
    eq([g.enabled, g.limitsPerDay.holder], [false, 100]);
  }],
);

tests.push(
  ["AWS Braket price list parses into per-task, per-shot and reserved-hour prices", () => {
    const prod = (sku, family, dev) => [sku, { productFamily: family, attributes: { devicename: dev } }];
    const term = (usd) => ({ T: { priceDimensions: { D: { pricePerUnit: { USD: String(usd) } } } } });
    const doc = { publicationDate: "2026-09-11T12:44:10Z",
      products: Object.fromEntries([prod("a", "Quantum Task", "Garnet"), prod("b", "Quantum Task-Shot", "Garnet"), prod("c", "Quantum Reservation", "Garnet"), prod("d", "Quantum Task-Shot", "Aspen-11"), prod("e", "Braket Managed Jobs QPU Task Shot", "Garnet")]),
      terms: { OnDemand: { a: term(0.3), b: term(0.00145), c: term(3000), d: term(0.00035), e: term(9) } } };
    const r = parseBraket([doc]);
    eq(r.devices, { Garnet: { perTask: 0.3, perShot: 0.00145, perHour: 3000 } }, "retired devices and managed-job rows are ignored");
    eq(r.publishedAt, "2026-09-11T12:44:10Z");
    const t = quantumTable(r, { index: 2.5 });
    const g = t.systems.find((s) => s.system === "IQM Garnet");
    eq([g.live, g.cost1kShots, g.perHour], [true, 1.75, 3000]);
    eq(t.systems.filter((s) => s.via === "AWS Braket").length, AWS_DEVICES.length, "fallback keeps every AWS device");
    eq(t.perHourRange, { min: 2500, max: 7200 });
    eq(t.multipleOfH100, { min: 1000, max: 2880 });
    eq(quantumTable(null, null).multipleOfH100, null, "no GPU index, no comparison");
    eq([g.qubits, g.perHourPerQubit], [20, 150], "reserved hour divided by the qubits the maker states");
  }],
  ["price reach: a max price reaches the GPUs asking that much or less", () => {
    const row = { gpu: "H100_SXM", label: "H100 SXM", index: 3, excluded: ["far"] };
    const obs = [["a", "H100_SXM", 2, 10, 5], ["a", "H100_SXM", 3, 30, 30], ["b", "H100_SXM", 4, 60, 10], ["far", "H100_SXM", 0.2, 500, 500], ["a", "A100_SXM", 1, 99, 99]];
    const r = priceReach(obs, row, 3);
    eq([r.units, r.marketplaces, r.cheapest, r.dearest], [100, 2, 2, 4]);
    eq(r.ladder.map((s) => [s.reachPct, s.price, s.units]), [[10, 2, 10], [25, 3, 40], [50, 4, 100], [75, 4, 100], [90, 4, 100], [100, 4, 100]], "the lowest listed price that covers each share");
    eq([r.max.units, r.max.reachPct, r.max.vsIndexPct, r.max.marketplaces], [40, 40, 0, 1], "a GPU asking exactly the max is reached");
    eq(priceReach(obs, row, 1.5).max.reachPct, 0);
    eq(priceReach(obs, row).max, undefined, "no max, no max block");
    const none = priceReach(obs, { gpu: "B300", label: "B300", index: 10 }, 9);
    eq([none.units, none.ladder, none.thin, none.max.reachPct], [0, [], true, null]);
  }],
  ["route: takes free GPUs cheapest first and names the cheaper listings it passed over", () => {
    const row = { gpu: "H100_SXM", label: "H100 SXM", index: 4, excluded: ["far"] };
    const obs = [["a", "H100_SXM", 2, 4, 0], ["n", "H100_SXM", 2.5, 3, null], ["a", "H100_SXM", 3, 2, 1], ["a", "H100_SXM", 3, 2, 2], ["b", "H100_SXM", 5, 8, 8], ["n", "H100_SXM", 9, 1, null], ["far", "H100_SXM", 0.2, 9, 9], ["b", "A100_SXM", 1, 9, 9]];
    const r = priceRoute(obs, row, 5, 0, { a: "Alpha" });
    eq(r.take.map((t) => [t.name, t.price, t.take, t.free, t.perHour]), [["Alpha", 3, 3, 3, 9], ["b", 5, 2, 8, 10]], "same marketplace and price are one step");
    eq([r.enough, r.filled, r.perHour, r.avgPrice, r.vsIndexPct], [true, 5, 19, 3.8, -5]);
    eq(r.skipped.map((s) => [s.marketplace, s.price, s.reason]), [["a", 2, "none-free"], ["n", 2.5, "free-count-not-reported"]], "a dearer listing is not a skip");
    eq([r.cheapestListed, r.cheapestFree, r.gapPct], [2, 3, 50]);
    eq([r.oneMarketplace.marketplace, r.oneMarketplace.perHour], ["b", 25]);
    const m = priceRoute(obs, row, 5, 4);
    eq([m.enough, m.filled, m.freeTotal, m.oneMarketplace], [false, 3, 3, null], "the max is respected");
    eq(m.skipped.length, 2, "listings above the max are not skips");
    const none = priceRoute(obs, { gpu: "B300", label: "B300", index: 10 });
    eq([none.enough, none.take, none.perHour, none.cheapestFree, none.gapPct], [false, [], null, null, null]);
    eq(priceRoute([["akash", "H100_SXM", 3, 2, 9]], row).take.map((t) => [t.typicalPrice, t.free]), [[true, 2]], "free never exceeds listed");
  }],
  ["price check: a price is placed among the GPUs listed, not among the listings", () => {
    const row = { gpu: "H100_SXM", label: "H100 SXM", index: 3, excluded: ["far"] };
    const obs = [["a", "H100_SXM", 2, 10, 5], ["a", "H100_SXM", 3, 30, 30], ["b", "H100_SXM", 4, 60, 10], ["far", "H100_SXM", 0.2, 500, 500], ["a", "A100_SXM", 1, 99, 99]];
    const c = priceCheck(obs, row, 3.5, { a: "Alpha", b: "Beta" });
    eq([c.units, c.marketplaces, c.cheaperThanPct, c.dearerThanPct, c.verdict], [100, 2, 60, 40, "cheaper-than-most"], "60 of 100 GPUs ask more than $3.50");
    eq([c.cheapest, c.dearest, c.vsIndexPct], [2, 4, 16.67]);
    eq(c.byMarketplace.map((m) => [m.name, m.cheapest, m.units]), [["Alpha", 2, 40], ["Beta", 4, 60]]);
    eq(c.levels, [[2, 10], [3, 30], [4, 60]]);
    eq(priceCheck(obs, row, 1.5).verdict, "below-all");
    eq(priceCheck(obs, row, 9).verdict, "above-all");
    eq(priceCheck(obs, row, 3).cheaperThanPct, 60, "an offer at the same price is neither cheaper nor dearer");
    const none = priceCheck(obs, { gpu: "B300", label: "B300", index: 10 }, 9);
    eq([none.verdict, none.units, none.thin], ["no-offers", 0, true]);
    eq([findGpuId("h100"), findGpuId("H100 SXM"), findGpuId("rtx-4090"), findGpuId("nope"), findGpuId("")], ["H100_SXM", "H100_SXM", "RTX4090", null, null]);
  }],
  ["quantum budget: what a sum of money buys, by the way each system bills", () => {
    const shot = { system: "S", via: "AWS Braket", perTask: 0.3, perShot: 0.08 };
    const gate = { system: "G", via: "Azure Quantum", perProgramMin: 25, per1qGateShot: 0.0002, per2qGateShot: 0.001 };
    const time = { system: "T", via: "IBM", perHour: 5760, hourKind: "runtime" };
    eq(budgetBuys(shot, 100), { kind: "shots", shots: 1246, spent: 99.98, needs: 0.38 }, "(100 - 0.30) / 0.08");
    eq(budgetBuys(shot, 100, 10).shots, 121, "the task fee is paid ten times");
    eq(budgetBuys(shot, 0.3).shots, 0, "the task fee alone buys no shot");
    eq(budgetBuys(gate, 100, 1, 40, 20), { kind: "shots", shots: 3571, spent: 99.99, needs: 25 }, "0.028 a shot");
    eq(budgetBuys(gate, 20, 1, 40, 20), { kind: "shots", shots: 0, spent: 0, needs: 25 }, "under the minimum per program");
    eq(budgetBuys(gate, 25, 1, 40, 20), { kind: "shots", shots: 892, spent: 25, needs: 25 }, "the minimum is charged and its shots are yours");
    eq(budgetBuys(gate, 100), null, "no gates given, no number");
    eq(budgetBuys(time, 96), { kind: "seconds", seconds: 60 });
    eq(budgetBuys({ system: "Q", perMonth: 125000 }, 100), null, "subscriptions are left out");
    eq(budgetBuys({ ...time, commitment: true }, 96), null, "a plan with a yearly minimum is left out");
    eq(budgetTable([time, shot, gate], 100, 1, 40, 20).map((r) => [r.system, r.kind]), [["G", "shots"], ["S", "shots"], ["T", "seconds"]]);
  }],
  ["same machine in two clouds: per gate against per shot, and runtime against per shot", () => {
    const aws = { system: "F", via: "AWS Braket", perTask: 0.3, perShot: 0.08 };
    const gate = { system: "F", via: "Azure Quantum", perProgramMin: 25, per1qGateShot: 0.0002, per2qGateShot: 0.001 };
    const aws2 = { system: "R", via: "AWS Braket", perTask: 0.3, perShot: 0.0005 };
    const time = { system: "R", via: "Azure Quantum", perHour: 7200, hourKind: "runtime" };
    const lone = { system: "L", via: "AWS Braket", perTask: 0.3, perShot: 0.01 };
    const [f, r, ...rest] = sameMachine([aws, gate, aws2, time, lone], 1000, 40, 20);
    eq(rest.length, 0, "a machine in one cloud is not compared");
    eq(f, { system: "F", kind: "gates", clouds: [{ via: "AWS Braket", cost: 80.3 }, { via: "Azure Quantum", cost: 28 }], cheaper: "Azure Quantum", ratio: 2.87, minShots: 309, maxGates2q: 72 });
    eq(r, { system: "R", kind: "runtime", clouds: [{ via: "AWS Braket", cost: 0.8 }, { via: "Azure Quantum", perSecond: 2 }], breakEvenSeconds: 0.4, breakEvenMsPerShot: 0.4 }, "0.80 buys 0.4 s at 2.00 a second");
    const small = sameMachine([aws, gate], 100, 40, 20)[0];
    eq([small.cheaper, small.clouds[1].cost, small.maxGates2q], ["AWS Braket", 25, null], "under minShots the minimum per program decides");
    eq(sameMachine([aws, { ...time, system: "F", commitment: true, hourKind: "reservation" }], 1000), [], "a reserved hour is not a second bill for one task");
  }],
  ["error mitigation raises the minimum per program on per-gate rows only", () => {
    const sys = quantumTable(null, null).systems, em = withMitigation(sys);
    const forte = (l) => l.find((x) => x.system === "IonQ Forte" && x.via === "Azure Quantum");
    eq([forte(sys).perProgramMin, forte(em).perProgramMin, forte(em).per2qGateShot], [25.7899, 168.195, 0.001121], "gate prices stay");
    eq(em.filter((x) => x.mitigation).map((x) => x.system), ["IonQ Aria 1", "IonQ Forte"]);
    eq(em.find((x) => x.via === "AWS Braket" && x.system === "IonQ Forte"), sys.find((x) => x.via === "AWS Braket" && x.system === "IonQ Forte"), "no line for it on the per-shot cloud");
    const a = sameMachine(sys, 1000, 40, 20)[0], b = sameMachine(em, 1000, 40, 20)[0];
    eq([a.cheaper, a.minShots, b.cheaper, b.clouds[1].cost, b.minShots], ["Azure Quantum", 319, "AWS Braket", 168.2, 2099], "the cheaper cloud flips back");
    eq(budgetBuys(forte(em), 100, 1, 40, 20).shots, 0, "100 dollars no longer reaches the minimum");
  }],
  ["clean shots: the bill divided by the share of shots with no gate error", () => {
    eq(cleanShare({ f1: 1, f2: 0.99 }, 0, 0), 1, "no gates, nothing to fail");
    eq(Math.round(cleanShare({ f1: 0.999, f2: 0.99 }, 10, 10) * 1e4) / 1e4, 0.8954);
    const sys = quantumTable(null, null).systems, rows = cleanTable(sys, 1000, 40, 20);
    eq(rows.some((r) => r.system === "QuEra Aquila" || r.system.startsWith("IBM")), false, "no gates or no price per shot: left out");
    eq(rows.length, 6, "five machines with gates, IonQ Forte twice; the retired IonQ Aria 1 is left out");
    eq(rows.map((r) => r.perCleanShot), [...rows.map((r) => r.perCleanShot)].sort((a, b) => a - b), "cheapest clean shot first");
    const aqt = rows.find((r) => r.system === "AQT IBEX-Q1");
    eq([aqt.cost, aqt.cleanShare, aqt.cleanShots, aqt.perShot, aqt.perCleanShot, aqt.halfDepth2q], [23.8, 0.7593, 759, 0.0238, 0.031343, 51]);
    for (const r of rows) eq(r.perCleanShot >= r.perShot, true, "a clean shot never costs less than a shot");
    eq(cleanTable(sys, 1000, 0, 0).every((r) => r.cleanShare === 1 && r.perCleanShot === r.perShot), true);
    eq(Object.keys(FIDELITY).every((k) => sys.some((x) => x.system === k && x.fidelity)), true, "every fidelity row is on a system");
  }],
  ["clean-shot crossings: where the dearer, cleaner machine starts to win", () => {
    const sys = quantumTable(null, null).systems, x = cleanCross(sys, 1000, 40);
    const one = x.find((c) => c.cheaper === "AQT IBEX-Q1" && c.cleaner === "IonQ Forte");
    eq(!!one, true, "IonQ Forte overtakes AQT IBEX-Q1");
    const per = (name, g) => cleanTable(sys, 1000, 40, g).find((r) => r.system === name && r.via === "AWS Braket").perCleanShot;
    eq(per("IonQ Forte", one.gates2q) < per("AQT IBEX-Q1", one.gates2q), true, "at the crossing the cleaner machine is cheaper per clean shot");
    eq(per("IonQ Forte", one.gates2q - 1) >= per("AQT IBEX-Q1", one.gates2q - 1), true, "one gate earlier it is not");
    eq(x.every((c) => 1000 * c.cleanShare >= 1), true, "no crossing where no clean shot is left");
    eq(x.some((c) => c.cheaper === "Rigetti Cepheus" && c.cleaner === "IonQ Forte"), false, "a crossing thousands of gates deep is not listed");
    eq(x.map((c) => c.gates2q), [...x.map((c) => c.gates2q)].sort((a, b) => a - b), "shallowest first");
  }],
  ["qubits needed: machines the circuit does not fit on are left out", () => {
    const sys = quantumTable(null, null).systems;
    eq(fitQubits(sys, 0).tooSmall.length, 0, "no filter without a number");
    const { fit, tooSmall } = fitQubits(sys, 30);
    eq(tooSmall.map((s) => s.system + "/" + s.qubits).sort(), ["AQT IBEX-Q1/12", "IQM Garnet/20"], "12 and 20 qubits are fewer than 30; a retired machine is not listed as too small");
    eq(retiredSystems(sys).map((s) => s.system + "/" + s.retired), ["IonQ Aria 1/2026"], "IonQ marks Aria as retired");
    eq(budgetTable(sys, 1000, 1, 40, 100).some((r) => r.system === "IonQ Aria 1"), false, "a retired machine is in no budget row");
    eq(sys.some((s) => s.system === "IonQ Aria 1" && s.per2qGateShot > 0), true, "its list price stays in the table");
    eq(fit.some((s) => s.system === "IonQ Forte" && s.via === "Azure Quantum"), true, "Forte on Azure takes the 36 qubits of the same machine on AWS");
    eq(fit.some((s) => s.system.startsWith("IBM")), true, "a system with no known qubit count stays in");
    eq(cleanTable(fit, 1000, 40, 100).length, 4, "four of the six clean-shot rows are left");
    eq(cleanCross(fit, 1000, 40).some((c) => c.cheaper === "AQT IBEX-Q1"), false, "a machine that is too small is in no crossing");
    eq(fitQubits(sys, 37).tooSmall.filter((s) => s.system === "IonQ Forte").length, 2, "at 37 qubits Forte is out in both clouds");
  }],
  ["a circuit as OpenQASM text: qubits and gates counted as written", async () => {
    const ghz = 'OPENQASM 2.0; include "qelib1.inc"; // GHZ\nqreg q[5]; creg c[5];\nh q[0]; cx q[0],q[1]; cx q[1],q[2]; cx q[2],q[3]; cx q[3],q[4];\nmeasure q -> c;';
    const g = countQasm(ghz);
    eq([g.version, g.qubits, g.gates1q, g.gates2q], ["2.0", 5, 1, 4], "one H, four CX; the measurement is not a gate");
    const b = countQasm("qreg q[4]; qreg r[4]; creg c[4]; h q; cx q,r; rz(pi/2) q[1]; barrier q; measure q[0] -> c[0]; if(c==1) x r[0];");
    eq([b.qubits, b.gates1q, b.gates2q], [8, 6, 4], "a gate on a whole register counts once per qubit");
    const d = countQasm("qreg q[3]; twice q[0],q[1],q[2]; ccx q[0],q[1],q[2]; c3x q[0],q[1],q[2],q[0];\ngate bell a,b { h a; cx a,b; }\ngate twice a,b,c { bell a,b; bell b,c; u3(pi/2,0,-(pi/4)) c; }");
    eq([d.gates1q, d.gates2q, d.expanded.ccx, d.unknown], [3 + 9, 2 + 6, 1, ["c3x"]], "defined gates are expanded, a Toffoli is 9 + 6, an undefined four-qubit gate is not counted");
    const q3 = countQasm("OPENQASM 3; qubit[3] q; bit[3] c; h q[0]; ctrl @ x q[0], q[1]; inv @ s q[2]; cz q[1], q[2];\nfor int i in [0:2] { rx(0.1) q[i]; }\nc = measure q;");
    eq([q3.version, q3.qubits, q3.gates1q, q3.gates2q, q3.warnings.length], ["3", 3, 3, 2, 2], "OpenQASM 3: a loop is counted once and says so");
    eq(countQasm("h $0; cx $0, $4;").qubits, 5, "physical qubits: the highest index used");
    for (const bad of ["  ", "gate x a { h a;", "qreg q[1]; gate a x { a x; } a q[0];", "x".repeat(QASM_MAX + 1)]) { let err = null; try { countQasm(bad); } catch (e) { err = e; } eq(!!err, true, "refused: " + bad.slice(0, 20)); }
    const env = { DB: stubDb() }, post = (body, qs = "") => handle(new Request("https://x.test/v1/quantum/circuit" + qs, { method: "POST", body }), env);
    const r = await post(ghz), j = await r.json();
    eq([r.status, j.circuit.gates2q, j.shots, j.tooSmall.length], [200, 4, 1000, 0]);
    eq(j.rows.map((x) => x.cost), cleanTable(withMitigation(quantumTable(null, null).systems), 1000, 1, 4).map((x) => x.cost), "the same rows as the clean-shot table for these counts");
    const big = await (await post(JSON.stringify({ qasm: "qreg q[30]; h q; cx q[0],q[1];" }), "?shots=100")).json();
    eq([big.circuit.qubits, big.shots, big.tooSmall.map((x) => x.system).sort()], [30, 100, ["AQT IBEX-Q1", "IQM Garnet"]], "JSON body; a 30-qubit circuit leaves the small machines out");
    eq((await handle(new Request("https://x.test/v1/quantum/circuit?qasm=" + encodeURIComponent("qreg q[2]; cx q[0],q[1];")), env)).status, 200, "a short circuit in the address");
    eq((await post("")).status, 400); eq((await post(ghz, "?shots=0")).status, 400);
    eq((await handle(new Request("https://x.test/v1/quantum/need", { method: "POST", body: ghz }), env)).status, 405, "POST is for the circuit route only");
  }],
  ["an analog machine is in no bill for a circuit made of gates", async () => {
    const sys = quantumTable(null, null).systems;
    eq(analogSystems(sys).map((s) => s.system), ["QuEra Aquila"], "AWS lists Aquila under Analog Hamiltonian Simulation");
    eq(budgetTable(sys, 100, 1, 40, 20).some((r) => r.system === "QuEra Aquila"), false, "gates given: left out");
    eq(budgetTable(sys, 100).find((r) => r.system === "QuEra Aquila")?.analog, true, "no gates: its shots are still priced, and the row says analog");
    eq(sys.find((s) => s.system === "QuEra Aquila").perShot > 0, true, "its list price stays in the table");
    const j = await (await handle(new Request("https://x.test/v1/quantum/budget?usd=100&gates_1q=40&gates_2q=20"), { DB: stubDb() })).json();
    eq([j.analog.map((s) => s.system), j.rows.some((r) => r.system === "QuEra Aquila")], [["QuEra Aquila"], false]);
  }],
  ["shots to buy: the clean-shot table turned around", () => {
    const sys = quantumTable(null, null).systems, rows = cleanNeed(sys, 1000, 0, 200);
    eq(rows.length, 6, "the same six rows as the clean-shot table");
    eq(rows.map((r) => r.cost), [...rows.map((r) => r.cost)].sort((a, b) => a - b), "smallest bill first");
    const aqt = rows.find((r) => r.system === "AQT IBEX-Q1"), sh = Math.ceil(1000 / Math.pow(0.987, 200) - 1e-9);
    eq([aqt.cleanShare, aqt.shots, aqt.tasks, aqt.cost, aqt.overhead], [0.073, sh, 7, Math.round((7 * 0.3 + 0.0235 * sh) * 100) / 100, Math.round(sh / 10) / 100], "13,703 shots are seven tasks: the machine takes 2,000 in one");
    for (const r of rows) eq(r.shots >= 1000 && Math.floor(r.shots * Math.pow(r.f2, 200) + 1e-6) >= 1000, true, "the shots bought leave the clean shots asked for");
    eq(cleanNeed(sys, 1000, 0, 0).every((r) => r.shots === 1000 && r.overhead === 1), true, "no gates: buy what you want");
    eq(cleanNeed(sys, 1000, 0, 100000).every((r) => r.shots === null && r.cost === null), true, "nothing survives: no price");
  }],
  ["release notes: a changelog entry as Markdown", () => {
    eq(md('<b>In the API.</b> <code>/v1/x?a=&amp;b=</code> on <a href="/quantum">Quantum prices</a>'), "**In the API.** `/v1/x?a=&b=` on [Quantum prices](https://flopx.xyz/quantum)");
    const e = entries('<h2 id="v0.9"><span class="ver">v0.9</span><time class="date" datetime="2026-12-01">2026-12-01</time></h2>\n<ul>\n<li>One</li>\n<li><b>Two</b></li>\n</ul>');
    eq(e, [{ ver: "v0.9.0", date: "2026-12-01", items: ["One", "**Two**"] }]);
    eq(notes(e[0]), "- One\n- **Two**\n\n2026-12-01 · [Changelog](https://flopx.xyz/changelog#v0.9.0)\n");
  }],
  ["price check with a count: the cheapest listed GPUs are taken first", () => {
    const row = { gpu: "H100_SXM", label: "H100 SXM", index: 3 };
    const obs = [["a", "H100_SXM", 2, 10, 5], ["a", "H100_SXM", 3, 30, 30], ["b", "H100_SXM", 4, 60, 10]];
    eq(priceCheck(obs, row, 3.5).fill, undefined, "no count, no fill");
    const f = priceCheck(obs, row, 3.5, {}, 20).fill;
    eq([f.count, f.filled, f.enough, f.avgPrice, f.topPrice, f.perHour, f.quotePerHour, f.vsQuotePct], [20, 20, true, 2.5, 3, 50, 70, 40], "10 at $2 and 10 at $3");
    const big = priceCheck(obs, row, 3.5, {}, 500).fill;
    eq([big.filled, big.enough, big.avgPrice, big.topPrice, big.quotePerHour, big.vsQuotePct], [100, false, 3.5, 4, 350, 0], "only 100 are listed");
    const none = priceCheck(obs, { gpu: "B300", label: "B300", index: 10 }, 9, {}, 4).fill;
    eq([none.filled, none.enough, none.avgPrice], [0, false, null]);
  }],
  ["candles: the ones in which a marketplace joined or left are listed", () => {
    const h = 3_600_000, t0 = Date.UTC(2026, 11, 2);
    const rows = [
      { ts: t0, by: { lium: 2.8 } }, { ts: t0 + 300_000, by: { lium: 2.8 } },
      { ts: t0 + h, by: { lium: 2.8, spheron: 4.6 } }, { ts: t0 + h + 300_000, by: { spheron: 4.6 } },
      { ts: t0 + 2 * h, by: {} }, { ts: t0 + 3 * h, by: { spheron: 4.6 } },
    ];
    eq(candleSourceChanges(rows, h, { spheron: "Spheron" }), [{ t: t0 + h, joined: ["Spheron"], left: ["lium"] }], "one entry per candle; a run with no source list is skipped");
    eq(candleSourceChanges(rows.slice(0, 2), h), []);
  }],
  ["index moves: a marketplace joining is not counted as a price move", () => {
    const h = 3_600_000, t0 = Date.UTC(2026, 11, 2);
    const rows = [
      { ts: t0, idx: 2.8, by: { lium: 2.8 } },
      { ts: t0 + h, idx: 2.8, by: { lium: 2.8 } },
      { ts: t0 + 2 * h, idx: 3.7, by: { lium: 2.8, spheron: 4.6 } },
      { ts: t0 + 3 * h, idx: 3.85, by: { lium: 2.94, spheron: 4.76 } },
    ];
    const m = seriesMoves(rows, { lium: "Lium", spheron: "Spheron" });
    eq([m.indexChange, m.likeForLike], [37.5, 4.24], "index +37.5%, the two marketplaces +5% and +3.48%");
    eq(m.sourceChanges.map((c) => [c.at, c.joined, c.left, c.changePct]), [["2026-12-02T02:00:00.000Z", ["Spheron"], [], 32.14]]);
    const flat = seriesMoves(rows.slice(0, 2));
    eq([flat.indexChange, flat.likeForLike, flat.sourceChangesTotal], [0, 0, 0], "same marketplaces, same price");
    eq(seriesMoves(rows.slice(0, 1)).indexChange, null, "one point is not a move");
    eq(bucketPoints([[0, 1], [10, 3], [70, 5]], 60), [[0, 2], [60, 5]], "bucketed average, as the chart draws it");
    eq(bucketPoints([[7, 1.23456]], 0), [[7, 1.2346]]);
  }],
  ["quantum gate billing: gates times shots, never below the minimum per program", () => {
    const forte = OTHER.find((o) => o.system === "IonQ Forte");
    const small = gateCost(forte, 40, 20, 1000);
    eq([small.atMinimum, Math.round(small.cost * 100) / 100], [false, 29], "40 one-qubit and 20 two-qubit gates, 1,000 shots");
    const tiny = gateCost(forte, 4, 2, 100);
    eq([tiny.atMinimum, tiny.cost], [true, 25.7899], "a tiny program pays the minimum");
    eq(OTHER.filter((o) => o.per1qGateShot > 0).map((o) => o.system), ["IonQ Aria 1", "IonQ Forte"]);
  }],
  ["quantum, one machine in two clouds: where the cheaper one flips", () => {
    const aws = { perTask: 0.3, perShot: 0.08 }, az = OTHER.find((o) => o.system === "IonQ Forte");
    const small = twoClouds(aws, az, 4, 2, 100);
    eq([small.cheaper, Math.round(small.perTask * 100) / 100, small.perGate], ["perTask", 8.3, 25.7899], "a small job pays the minimum per program");
    const big = twoClouds(aws, az, 40, 20, 1000);
    eq([big.cheaper, Math.round(big.perTask * 100) / 100, Math.round(big.perGate * 100) / 100], ["perGate", 80.3, 29]);
    eq(Math.round(big.minShots), 319, "below about 319 shots the per-task cloud wins for any circuit");
    eq(Math.floor(big.maxGates2q), 65, "with 40 one-qubit gates, up to 65 two-qubit gates at 1,000 shots");
    eq(twoClouds(aws, az, 40, 90, 1000).cheaper, "perTask", "a deep circuit is cheaper where gates are not counted");
  }],
  ["quantum price log: only prices that really moved are recorded, newest first", () => {
    const snap = (garnet, at) => ({ fetchedAt: at, devices: { Garnet: garnet, Aquila: { perTask: 0.3, perShot: 0.01, perHour: 2500 } } });
    const a = snap({ perTask: 0.3, perShot: 0.00145, perHour: 3000 }, Date.UTC(2026, 11, 8));
    const b = snap({ perTask: 0.3, perShot: 0.0016, perHour: 2700 }, Date.UTC(2026, 11, 9));
    eq(diffBraket(null, a), [], "first read has nothing to compare with");
    eq(diffBraket(a, a), [], "same prices, no entry");
    const d = diffBraket(a, b);
    eq(d.map((c) => [c.system, c.field, c.from, c.to, c.changePct]), [["IQM Garnet", "perShot", 0.00145, 0.0016, 10.3], ["IQM Garnet", "perHour", 3000, 2700, -10]]);
    eq(d[0].at, "2026-12-09T00:00:00.000Z");
    eq(diffBraket(a, { fetchedAt: 1, devices: { Garnet: { perTask: 0.3 } } }), [], "a price missing from one read is not a change");
    const log0 = appendLog(null, [], Date.UTC(2026, 11, 8));
    eq(log0, { since: "2026-12-08T00:00:00.000Z", changes: [] }, "the log starts empty with the day watching began");
    const log1 = appendLog(log0, d, Date.UTC(2026, 11, 9));
    eq([log1.since, log1.changes.length], ["2026-12-08T00:00:00.000Z", 2], "since never moves");
    const t = quantumTable(b, null, log1);
    eq([t.changes.since, t.changes.tracked, t.changes.items.length], ["2026-12-08T00:00:00.000Z", 18, 2]);
    eq(quantumTable(b, null).changes, { since: null, tracked: 18, items: [] }, "no log yet");
  }],
  ["a page for every quantum computer, written from the same data as the API", () => {
    eq([machineKey("IBM Quantum (Flex)"), machineSlug("IBM Quantum (Flex)"), machineSlug("AQT IBEX-Q1"), machineSlug("Quantinuum H2 (Premium)")], ["IBM Quantum", "ibm-quantum", "aqt-ibex-q1", "quantinuum-h2"]);
    const ms = machines();
    eq(ms.map((m) => m.slug), ["aqt-ibex-q1", "ionq-forte", "iqm-emerald", "iqm-garnet", "quera-aquila", "rigetti-cepheus", "ibm-quantum", "ionq-aria-1", "quantinuum-h2", "pasqal-fresnel"]);
    eq(ms.find((m) => m.slug === "ionq-forte").rows.map((r) => r.via), ["AWS Braket", "Azure Quantum"], "one machine, two clouds, one page");
    const web = pagePath(new URL("../web/", import.meta.url)), out = buildPages(web);
    const forte = out["quantum/ionq-forte.html"];
    ok(forte.includes("<h1>IonQ Forte</h1>") && forte.includes("$0.08") && forte.includes("$7,000") && forte.includes("87,497 shots") && forte.includes('rel="canonical" href="https://flopx.xyz/quantum/ionq-forte"'), "price, hour, break-even and canonical address");
    ok(forte.includes("$168.20") && forte.includes("error mitigation on"), "the per-gate cloud is priced with mitigation on, as it is by default");
    ok(out["quantum/ionq-aria-1.html"].includes("<b>Retired.</b>") && !out["quantum/ionq-aria-1.html"].includes("the calculator</a>"), "a retired machine says so and is not sent to the calculator");
    ok(out["quantum/quera-aquila.html"].includes("<b>An analog machine.</b>"), "an analog machine says so");
    ok(out["quantum/pasqal-fresnel.html"].includes("€3,000") && !out["quantum/pasqal-fresnel.html"].includes("What a run costs"), "no run is priced where the list has no per-shot price");
    ok(out["sitemap.xml"].includes("<loc>https://flopx.xyz/quantum/rigetti-cepheus</loc>") && out["sitemap.xml"].includes("<loc>https://flopx.xyz/quantum</loc>") && !out["sitemap.xml"].includes("embed"), "sitemap lists the pages meant to be found");
    for (const [f, s] of Object.entries(out)) ok(pageExists(web + f) && readPage(web + f, "utf8").replace(/\r\n/g, "\n") === s, "web/" + f + " is stale: run node scripts/quantum-pages.mjs");
  }],
  ["shots per task: a run over the machine's limit is several tasks, each with its fee", () => {
    const sys = quantumTable(null, null).systems, aws = (name) => sys.find((s) => s.system === name && s.via === "AWS Braket");
    eq(AWS_DEVICES.map((d) => [d.device, d.maxShots ?? null, d.minShots ?? null]), [["IBEX-Q1", 2000, null], ["Forte-1", null, 100], ["Emerald", 20000, null], ["Garnet", 20000, null], ["Aquila", 1000, null], ["Cepheus-1-108Q", 50000, null]], "as the AWS quotas page states them");
    eq([tasksFor(aws("AQT IBEX-Q1"), 2000), tasksFor(aws("AQT IBEX-Q1"), 2001), tasksFor(aws("IonQ Forte"), 1e6)], [1, 2, 1]);
    eq(Math.round(shotBill(aws("AQT IBEX-Q1"), 3, 10000) * 100) / 100, 709.5, "3 × (5 × 0.30 + 10,000 × 0.0235)");
    for (const s of sys.filter((x) => x.via === "AWS Braket")) for (const t of [1, 7, 300]) {
      const e = breakEven(s, t); // the first size at which the bill reaches the hour
      ok(shotBill(s, t, e) >= s.perHour - 1e-6 && (e === 1 || shotBill(s, t, e - 1) < s.perHour), s.system + " breaks even at " + e + " × " + t);
      for (const usd of [1, 9, 100, 5000]) { const b = budgetBuys(s, usd, t), n = b.shots;
        ok(n === 0 ? usd < b.needs : shotBill(s, t, n) <= usd + 1e-6 && shotBill(s, t, n + 1) > usd, s.system + ": " + n + " shots are the most " + usd + " buys over " + t); }
    }
    const b = budgetBuys(aws("Rigetti Cepheus"), 100); eq([b.shots, b.sentAs], [231764, 5], "five task fees, not one");
    eq([budgetBuys(aws("IonQ Forte"), 5).shots, budgetBuys(aws("IonQ Forte"), 5).needs], [0, 8.3], "fewer than 100 shots cannot be sent");
    const c = cleanTable(sys, 10000, 0, 0).find((r) => r.system === "AQT IBEX-Q1"); eq([c.tasks, c.cost], [5, 236.5]);
    const r = reserveTable(sys, 1, 100000).find((x) => x.system === "Rigetti Cepheus"); eq([r.sentAs, r.onDemand, r.breakEvenTasks], [2, 43.1, 191]);
  }],
  ["oracle v2: /v1/oracle names the hourly record only when it is set", async () => {
    const get = (env) => handle(new Request("https://x.test/v1/oracle"), env).then((r) => r.json());
    eq((await get({ DB: stubDb() })).v2, undefined);
    const v = { hour: 500_000, ok: true, tx: "0xab", pushedAt: 7 }, j = await get({ DB: stubDb({ first: { v: JSON.stringify(v) } }), ORACLE_V2_ADDRESS: "0x2" });
    eq([j.v2.address, j.v2.lastPush, j.v2.lastHour], ["0x2", { tx: "0xab", at: 7 }, new Date(500_000 * 3_600_000).toISOString()]);
  }],
  ["oracle v2: each id is due once an hour, whatever minute its last record came", () => {
    const H = 3_600_000, t = 500_000 * H, rows = [{ gpu: "H100_SXM", index: 3 }, { gpu: "RTX4090", index: 0.4 }, { gpu: "B200", index: 9 }];
    const on = (id, ms) => [gpuId(id), { price: 1n, updatedAt: ms / 1000 }];
    const due = (at, chain) => toFix(toPrices(rows, at), new Map(chain)).map((x) => gpuName(x.id));
    eq(due(t + 10_000, [on("H100_SXM", t - 120_000), on("RTX4090", t + 5_000)]), ["H100_SXM", "B200"], "two minutes old but from the hour before: due; from this hour: not; never pushed: due");
    eq(due(t + 59 * 60_000, [on("H100_SXM", t), on("RTX4090", t), on("B200", t)]), [], "nothing more in the same hour");
    eq(due(t - 60_000, [on("H100_SXM", t), on("RTX4090", t), on("B200", t)]), [], "a late run is not due");
  }],
  ["a whole quantum computer by the hour, and the same money in H100s", async () => {
    const sys = quantumTable(null, null).systems, rows = hoursTable(sys, 24, 4);
    eq(rows.map((r) => r.cost), [...rows.map((r) => r.cost)].sort((a, b) => a - b), "cheapest first");
    const ceph = rows.find((r) => r.system === "Rigetti Cepheus" && r.via === "AWS Braket");
    eq([ceph.cost, ceph.h100s, ceph.h100Hours, ceph.hourKind], [98400, 1025, 24600, "reservation"], "24 × 4,100; 4,100 / 4; 98,400 / 4");
    eq(rows.filter((r) => r.hourKind === "runtime").map((r) => r.system), ["IBM Quantum (Pay-As-You-Go)", "Rigetti Cepheus"], "no rates that need a yearly commitment");
    ok(!rows.some((r) => /Aria|Quantinuum|Pasqal/.test(r.system)), "retired, monthly and euro prices are left out");
    eq([hoursTable(sys, 1)[0].h100s, hoursTable(sys, 1)[0].h100Hours], [null, null], "no GPU price, no comparison");
    const env = { DB: stubDb() }, get = (qs) => handle(new Request("https://x.test/v1/quantum/hours" + qs), env);
    const j = await (await get("?hours=72")).json(); eq([j.hours, j.rows[0].system, j.rows[0].cost, j.h100SxmPerHour], [72, "QuEra Aquila", 180000, null]);
    eq([(await get("?hours=0")).status, (await get("?hours=1.5")).status, (await get("?hours=8761")).status, (await get("")).status], [400, 400, 400, 200]);
  }],
  ["book the machine or pay per shot: the on-demand bill against one reserved hour", async () => {
    const sys = quantumTable(null, null).systems, rows = reserveTable(sys, 10, 1000);
    eq(rows.map((r) => r.system), ["IonQ Forte", "AQT IBEX-Q1", "QuEra Aquila", "IQM Garnet", "IQM Emerald", "Rigetti Cepheus"], "AWS machines only, largest share of the hour first");
    const forte = rows[0], ceph = rows[5];
    eq([forte.onDemand, forte.reservedHour, forte.ofHour, forte.cheaper, forte.breakEvenShots], [803, 7000, 0.1147, "onDemand", 8747], "10 × (0.30 + 1000 × 0.08) = 803; even at (700 - 0.30) / 0.08 shots per task");
    eq([ceph.onDemand, ceph.ofHour], [7.25, 0.0018]);
    eq(rows.find((r) => r.system === "QuEra Aquila").analog, true, "an analog machine is marked");
    eq(reserveTable(sys, 1, 87_497).find((r) => r.system === "IonQ Forte").cheaper, "reservedHour", "0.30 + 87,497 × 0.08 passes 7,000");
    eq(reserveTable(sys, 1, 87_496).find((r) => r.system === "IonQ Forte").cheaper, "onDemand");
    eq(reserveTable(sys, 1, 1).find((r) => r.system === "IonQ Forte").breakEvenShots, 87_497);
    eq(reserveTable(sys, 30_000, 1).find((r) => r.system === "QuEra Aquila").breakEvenShots, 0, "30,000 task fees alone pass a 2,500 hour");
    ok(rows.every((r) => r.via === "AWS Braket"), "clouds that do not sell both ways are left out");
    const env = { DB: stubDb() }, get = (qs) => handle(new Request("https://x.test/v1/quantum/reserve" + qs), env);
    const j = await (await get("?tasks=10&shots=1000&qubits=30")).json();
    eq([j.rows.map((r) => r.system), j.tooSmall.map((x) => x.system).includes("AQT IBEX-Q1")], [["IonQ Forte", "QuEra Aquila", "IQM Emerald", "Rigetti Cepheus"], true], "a 30-qubit circuit: smaller machines are left out");
    eq([(await get("?tasks=0")).status, (await get("?shots=1.5")).status, (await get("")).status], [400, 400, 200]);
  }],
  ["quantum price record: every machine of the AWS list since 2020, a step per new price", async () => {
    const h = quantumHistory(null);
    eq([h.machines, h.prices, h.moved, h.lists.count], [25, 61, 0, 35]);
    eq(h.watch, { since: null, moved: 0 }, "no log of our own yet");
    const ionq = h.makers.find((m) => m.provider === "IonQ");
    eq(ionq.steps.map((s) => [s.date.slice(0, 4), s.perShot, s.devices]), [["2020", 0.01, ["IonQdevice"]], ["2023", 0.03, ["Aria-1", "Aria-2"]], ["2024", 0.08, ["Forte-1"]]], "a same-priced machine adds no step; of two in one list the dearer counts");
    eq(h.makers.find((m) => m.provider === "Rigetti").steps.map((s) => s.perShot), [0.00035, 0.0009, 0.000425], "a maker's price can go down as well");
    eq(h.makers.filter((m) => m.left).map((m) => [m.provider, m.left]), [["D-Wave", "2022-11-17"], ["OQC", "2024-06-28"], ["Xanadu", "2023-10-18"]], "left only when every machine of the maker is out of the list");
    ok(AWS_HISTORY.every((d) => d.perTask === 0.3 && d.perShot > 0 && (!d.gone || d.gone > d.listed)), "every row has both prices and leaves after it arrives");
    for (const d of quantumTable(null, null).systems.filter((s) => s.via === "AWS Braket")) ok(AWS_HISTORY.some((r) => r.perShot === d.perShot && !r.gone && d.system.startsWith(r.provider)), d.system + " is in the record at today's price");
    eq(quantumHistory({ since: "2026-12-09T00:00:00.000Z", changes: [{}, {}] }).watch, { since: "2026-12-09T00:00:00.000Z", moved: 2 });
    const res = await handle(new Request("https://x.test/v1/quantum/history"), { DB: stubDb() });
    eq([res.status, (await res.json()).devices.length], [200, 25]);
  }],
  ["GeckoTerminal trades fill the swap log when the RPC refuses", () => {
    const t = (block, kind, from, to, ts) => ({ attributes: { block_number: block, kind, from_token_amount: from, to_token_amount: to, block_timestamp: ts, is_anomalous: false } });
    const rows = parseGtTrades({ data: [t(12, "sell", "1000", "0.002", "2026-12-03T13:00:02Z"), t(11, "buy", "0.001", "1000", "2026-12-03T13:00:01Z"), t(11, "buy", "0.003", "1000", "2026-12-03T13:00:01Z"), t(9, "buy", "1", "1", "2026-12-03T12:00:00Z")] }, 10);
    eq(rows.map((r) => [r.block, r.logIndex - GT_LOG_BASE, r.side, r.eth, r.priceEth]), [[11, 0, "buy", 0.003, 0.000003], [11, 1, "buy", 0.001, 0.000001], [12, 0, "sell", 0.002, 0.000002]]);
  }],
  ["swap sync: no JSON-RPC batches, stays in budget, reports how far it got", async () => {
    const word = (v) => (v < 0n ? (1n << 256n) + v : v).toString(16).padStart(64, "0");
    const log = (block) => ({ blockNumber: "0x" + block.toString(16), logIndex: "0x0", data: "0x" + word(-(10n ** 15n)) + word(10n ** 21n) + word(1n << 96n) + word(1n) + word(0n) + word(0n) });
    const calls = [];
    const fake = async (_u, o) => {
      const b = JSON.parse(o.body); calls.push(b);
      if (Array.isArray(b)) return new Response("no batches", { status: 429 });
      if (b.method === "eth_getLogs") return Response.json({ result: [log(101), log(102), log(103)] });
      return Response.json({ result: { number: b.params[0], timestamp: "0x" + (1000 + parseInt(b.params[0], 16)).toString(16) } });
    };
    const all = await fetchSwaps(fake, 100, 200);
    eq([all.swaps.length, all.done, all.scannedTo, all.swaps[0].ts], [3, true, 200, 1101000]);
    ok(calls.every((c) => !Array.isArray(c)), "one block per call");
    calls.length = 0;
    const part = await fetchSwaps(fake, 100, 200, 4); // room for getLogs + 1 block (each call keeps 3 subrequests for retries)
    eq([part.swaps.length, part.done, part.scannedTo, calls.length], [1, false, 101, 2]);
  }],
  ["a partner token gives a tier, and only the higher tier counts", async () => {
    const PAPA = "0x" + "ab".repeat(20), partners = [{ id: "paparazzi", token: PAPA, min: 1_000_000, tier: "holder" }];
    // an RPC that knows two tokens: XFLOP (18 decimals) and the partner token (9 decimals)
    const chain = (xflop, papa, fail = false) => { const f = async (_u, init) => { const { params: [{ to, data }] } = JSON.parse(init.body); f.calls.push(to === PAPA ? "papa" : "xflop");
      if (to === PAPA && fail) return new Response("{}", { status: 400 });
      const v = to !== PAPA ? BigInt(xflop) * 10n ** 18n : data.startsWith("0x313ce567") ? 9n : BigInt(papa) * 10n ** 9n;
      return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: "0x" + v.toString(16).padStart(64, "0") })); }; f.calls = []; return f; };
    eq(await tokenBalance(chain(0, 2_500_000), PAPA, "0x" + "11".repeat(20)), 2_500_000, "decimals come from the token");
    eq(await partnerTier(chain(0, 2_000_000), "0x" + "11".repeat(20), "free", partners), { partner: "paparazzi", tier: "holder" });
    eq(await partnerTier(chain(0, 999_999), "0x" + "11".repeat(20), "free", partners), null, "below the minimum");
    const rich = chain(0, 2_000_000);
    eq([await partnerTier(rich, "0x" + "11".repeat(20), "pro", partners), await partnerTier(rich, "0x" + "11".repeat(20), "holder", partners), rich.calls.length], [null, null, 0], "not asked when it cannot raise the tier");
    eq([betterTier("free", "holder"), betterTier("pro", "holder"), betterTier("supporter", "supporter")], ["holder", "pro", "supporter"]);
    ok(PARTNERS.every((x) => x.token === null || /^0x[0-9a-fA-F]{40}$/.test(x.token)), "a partner is off until its token address is set");
    const off = chain(0, 2_000_000);
    eq([await partnerTier(off, "0x" + "11".repeat(20), "free", [{ id: "x", token: null, min: 1, tier: "holder" }]), off.calls.length], [null, 0], "no address, nothing read");
    const wallet = privateKeyToAccount("0x" + "22".repeat(32)), db = authDb();
    const { message } = await createNonce(db, wallet.address);
    const r = await verifyAndIssue(db, chain(0, 2_000_000), message, await wallet.signMessage({ message }), partners);
    eq([r.status, r.account.tier, r.account.balance, r.account.partner], [200, "holder", 0, "paparazzi"], "no XFLOP, enough of the partner token");
    const row = db.keys.get(wallet.address); row.checked = 0; // force a re-read
    eq((await accountFor(db, chain(0, 0), r.key, partners)).tier, "free", "sold the partner token: back to free at the next read");
    row.tier = "holder"; row.checked = 0;
    eq((await accountFor(db, chain(0, 0, true), r.key, partners)).tier, "holder", "a failed read keeps the last known tier");
    row.checked = 0;
    eq((await accountFor(db, chain(6_000_000, 2_000_000), r.key, partners)).tier, "pro", "XFLOP gives more: XFLOP counts");
  }],
  ["wallet sign-in issues a key with the right tier", async () => {
    const wallet = privateKeyToAccount("0x" + "11".repeat(32));
    const db = authDb();
    const { message, nonce } = await createNonce(db, wallet.address.toLowerCase());
    eq(parseMessage(message).address, wallet.address, "checksummed address in the message");
    const signature = await wallet.signMessage({ message });
    const r = await verifyAndIssue(db, balanceRpc(2_000_000), message, signature);
    eq([r.status, r.account.tier, r.account.balance], [200, "holder", 2_000_000]);
    ok(r.key.startsWith("fx_") && r.key.length === 51, "key format");
    ok(!db.nonces.has(nonce), "nonce is single-use");
    eq((await verifyAndIssue(db, balanceRpc(2_000_000), message, signature)).status, 401, "replay refused");
    const acc = await accountFor(db, balanceRpc(0), r.key);
    eq([acc.address, acc.tier], [wallet.address, "holder"]);
    eq(await accountFor(db, balanceRpc(0), "fx_" + "0".repeat(48)), null, "unknown key");
    eq([tierFor(HOLDER_MIN), tierFor(HOLDER_MIN - 1), tierFor(99_999), tierFor(100_000), tierFor(5_000_000), tierFor(0)], ["holder", "supporter", "free", "supporter", "pro", "free"]);
  }],
  ["sign-in refuses a signature from another wallet", async () => {
    const owner = privateKeyToAccount("0x" + "22".repeat(32)), other = privateKeyToAccount("0x" + "33".repeat(32));
    const db = authDb();
    const { message } = await createNonce(db, owner.address);
    const r = await verifyAndIssue(db, balanceRpc(5), message, await other.signMessage({ message }));
    eq(r.status, 401);
    eq((await createNonce(db, "0xnope").catch(() => "bad")), "bad", "malformed address");
  }],
  ["sign-in still issues a key when the RPC is down", async () => {
    const w = privateKeyToAccount("0x" + "44".repeat(32));
    const db = authDb();
    const { message } = await createNonce(db, w.address);
    const down = async () => new Response("busy", { status: 400 });
    const r = await verifyAndIssue(db, down, message, await w.signMessage({ message }));
    eq([r.status, r.account.tier, r.account.balance], [200, "free", null]);
    const acc = await accountFor(db, down, r.key);
    eq([acc.tier, acc.balance], ["free", null], "pending balance stays unknown");
  }],
);

/** Run all tests, return [{name, ok, error}] */
export async function runAll() {
  const out = [];
  for (const [name, fn] of tests) {
    try { await fn(); out.push({ name, ok: true }); } catch (e) { out.push({ name, ok: false, error: String(e?.stack ?? e) }); }
  }
  return out;
}

function x402Db() {
  const pays = new Map(), bal = new Map();
  const st = (sql, args = []) => ({
    bind(...a) { return st(sql, a); },
    async first() {
      if (sql.includes("FROM x402_payments")) return pays.get(args[0]) ?? null;
      if (sql.startsWith("UPDATE x402_balance SET usd_micro = usd_micro -")) {
        const [price, , , payer, min] = args; const b = bal.get(payer);
        if (!b || b.usd_micro < min) return null;
        b.usd_micro -= price; b.spent_micro += price; return { usd_micro: b.usd_micro };
      }
      if (sql.includes("FROM x402_balance")) return bal.get(args[0]) ?? null;
      if (sql.includes("FROM ask_usage") || sql.includes("ask_usage")) return { n: 999 };
      return null;
    },
    async run() {
      if (sql.startsWith("INSERT OR IGNORE INTO x402_payments")) {
        if (pays.has(args[0])) return { meta: { changes: 0 } };
        pays.set(args[0], { payer: args[1] }); return { meta: { changes: 1 } };
      }
      if (sql.startsWith("INSERT INTO x402_balance")) { const b = bal.get(args[0]) ?? { usd_micro: 0, spent_micro: 0 }; b.usd_micro += args[1]; bal.set(args[0], b); }
      if (sql.startsWith("UPDATE x402_balance SET usd_micro = usd_micro +")) { const b = bal.get(args[3]); b.usd_micro += args[0]; b.spent_micro -= args[1]; }
      return { meta: { changes: 1 } };
    },
  });
  return { pays, bal, prepare: (sql) => st(sql) };
}
/** Fake chain: txs = { hash: {kind:"usdg"|"eth", from, value, ts} } */
const chainRpc = (txs) => { let last = null; return async (_u, o) => {
  const b = JSON.parse(o.body); if (txs[b.params[0]]) last = txs[b.params[0]]; const t = txs[b.params[0]] ?? (b.method === "eth_getBlockByNumber" ? last : null);
  const word = (v) => "0x" + BigInt(v).toString(16).padStart(64, "0");
  if (b.method === "eth_getTransactionReceipt") return Response.json({ result: t && { status: "0x1", blockNumber: "0x10", logs: t.kind === "usdg"
    ? [{ address: USDG, topics: ["0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef", "0x" + t.from.slice(2).padStart(64, "0"), "0x" + PAY_TO.slice(2).padStart(64, "0")], data: word(t.value) }] : [] } });
  if (b.method === "eth_getTransactionByHash") return Response.json({ result: { from: t.from, to: t.kind === "eth" ? PAY_TO : USDG, value: t.kind === "eth" ? "0x" + BigInt(t.value).toString(16) : "0x0" } });
  if (b.method === "eth_getBlockByNumber") return Response.json({ result: { timestamp: "0x" + Math.floor(t.ts / 1000).toString(16) } });
  return Response.json({ error: { message: "?" } });
}; };
const H = (n) => "0x" + String(n).repeat(64).slice(0, 64);

tests.push(
  ["x402: 402 quote, header parsing", () => {
    const q = paymentRequired("https://flopx.xyz/v1/ask", 3000);
    eq([q.x402Version, q.accepts.length, q.accepts[0].amount, q.accepts[0].network, q.accepts[0].payTo.toLowerCase()], [2, 2, "20000", "eip155:4663", PAY_TO]);
    ok(BigInt(q.accepts[1].amount) > 6_666_666_666_666n, "ETH amount covers $0.02 with margin");
    eq(paymentRequired("u", null).accepts.length, 1, "no ETH price, USDG only");
    const p = { txHash: H(1), signature: "0x" + "ab".repeat(65) };
    eq(parsePayment(btoa(JSON.stringify(p))), { kind: "transfer", ...p });
    eq(parsePayment(JSON.stringify({ x402Version: 2, payload: p })), { kind: "transfer", ...p });
    eq([parsePayment("junk"), parsePayment(btoa('{"txHash":"0x12"}')), parsePayment(null)], [null, null, null]);
  }],
  ["x402: a transfer is credited once, only to the wallet that paid, and charged per answer", async () => {
    const payer = privateKeyToAccount("0x" + "22".repeat(32)), other = privateKeyToAccount("0x" + "33".repeat(32));
    const now = Date.parse("2026-12-04T08:00:00Z");
    const from = payer.address.toLowerCase();
    const chain = chainRpc({ [H(1)]: { kind: "usdg", from, value: 50_000, ts: now - 60_000 }, [H(2)]: { kind: "eth", from, value: 10n ** 16n, ts: now - 60_000 }, [H(3)]: { kind: "usdg", from, value: 1_000_000, ts: now - 8 * 86_400_000 } });
    const db = x402Db(), sig = (acc, h) => acc.signMessage({ message: paymentMessage(h) });
    const eth = async () => 3000;
    const p1 = { txHash: H(1), signature: await sig(payer, H(1)) };
    const a = await charge(db, chain, p1, eth, { now });
    eq([a.payer, a.credited, a.balanceMicro], [from, 50_000, 30_000], "$0.05 in, one answer out");
    eq((await charge(db, chain, p1, eth, { now })).balanceMicro, 10_000, "same header, not credited twice");
    const low = await charge(db, chain, p1, eth, { now }).catch((e) => e);
    ok(low instanceof PaymentError && low.balanceMicro === 10_000, "balance too low");
    const stolen = await charge(db, chain, { txHash: H(1), signature: await sig(other, H(1)) }, eth, { now }).catch((e) => e);
    ok(stolen instanceof PaymentError && /another wallet/.test(stolen.message), "someone else's transfer");
    const wrong = await charge(x402Db(), chain, { txHash: H(1), signature: await sig(other, H(1)) }, eth, { now }).catch((e) => e);
    ok(wrong instanceof PaymentError && /not from the wallet that paid/.test(wrong.message), "first use by a stranger");
    const e = await charge(db, chain, { txHash: H(2), signature: await sig(payer, H(2)) }, eth, { now });
    eq([e.credited, e.balanceMicro], [30_000_000, 30_000_000 + 10_000 - 20_000], "0.01 ETH at $3000 = $30");
    const old = await charge(db, chain, { txHash: H(3), signature: await sig(payer, H(3)) }, eth, { now }).catch((e) => e);
    ok(old instanceof PaymentError && /older than 7 days/.test(old.message), "old transfers refused");
  }],
  ["/v1/ask over the daily limit answers 402 with payment instructions", async () => {
    const env = { DEEPSEEK_API_KEY: "k", DB: x402Db() };
    const r = await handle(new Request("https://flopx.xyz/v1/ask", { method: "POST", body: JSON.stringify({ question: "cheapest H100?" }), headers: { "sec-fetch-site": "same-origin" } }), env, async () => new Response("down", { status: 500 }));
    eq(r.status, 402);
    const body = await r.json(), hdr = JSON.parse(atob(r.headers.get("payment-required")));
    eq([body.x402Version, body.accepts[0].asset.toLowerCase(), hdr.accepts[0].amount], [2, USDG, "20000"]);
    ok(/daily free limit/.test(body.error) && r.headers.get("access-control-expose-headers").includes("payment-required"), "message and CORS");
  }],
  ["/v1/ask/paid has no free tier: always 402, exact first when the relayer is set", async () => {
    const down = async () => new Response("down", { status: 500 });
    const env = { DEEPSEEK_API_KEY: "k", X402_RELAYER_KEY: "0x" + "1".repeat(64), DB: x402Db() };
    // No body at all, as a listing checker would send it: still a payment request and never a free answer or a 400.
    for (const init of [{ method: "POST" }, { method: "POST", body: JSON.stringify({ question: "cheapest H100?" }) }, {}]) {
      const r = await handle(new Request("https://flopx.xyz/v1/ask/paid", { ...init, headers: { "sec-fetch-site": "same-origin" } }), env, down);
      eq(r.status, 402);
      const hdr = JSON.parse(atob(r.headers.get("payment-required")));
      eq([hdr.accepts[0].scheme, hdr.accepts[0].amount, hdr.resource.url], ["exact", "20000", "https://flopx.xyz/v1/ask/paid"]);
    }
    const off = await handle(new Request("https://flopx.xyz/v1/ask/paid", { method: "POST", headers: { "sec-fetch-site": "same-origin" } }), { DEEPSEEK_API_KEY: "k", DB: x402Db() }, down);
    eq(JSON.parse(atob(off.headers.get("payment-required"))).accepts[0].scheme, "flopx-transfer");
  }],
  ["/v1/export format=lines: the rows as an array of strings, no long text field", async () => {
    const rows = [{ gpu: "H100_SXM", ts: Date.UTC(2026, 11, 13, 15, 35, 12, 722), idx: 2.8, min: 2.55, max: 7.0716, providers: 3, offers: 127, available: 96 },
      { gpu: "H100_SXM", ts: Date.UTC(2026, 11, 13, 15, 40, 12), idx: 2.81, min: 2.55, max: 7.0716, providers: 3, offers: 127, available: null }];
    const st = { bind() { return st; }, first: async () => null, all: async () => ({ results: rows }), run: async () => ({}) };
    const env = { DB: { prepare: () => st, batch: async () => [] } }, h = { "sec-fetch-site": "same-origin" };
    const get = async (q) => { const r = await handle(new Request("https://flopx.xyz/v1/export?" + q, { headers: h }), env); return [r.status, r.headers.get("content-type"), r.status === 200 && /json/.test(r.headers.get("content-type")) ? await r.json() : await r.text()]; };
    const [s1, , j] = await get("gpu=H100_SXM&format=lines&preview");
    eq([s1, Object.keys(j).sort()], [200, ["columns", "days", "gpu", "lines", "preview", "rows", "step"]], "lines in place of csv");
    eq([j.gpu, j.days, j.step, j.rows, j.columns.length], ["H100_SXM", 30, "5m", 2, 8]);
    eq(j.lines, ["2026-12-13T15:35:12.722Z,H100_SXM,2.8,2.55,7.0716,3,127,96", "2026-12-13T15:40:12.000Z,H100_SXM,2.81,2.55,7.0716,3,127,"], "one string per row, no header line, an empty cell where a value is missing");
    const [, , k] = await get("gpu=H100_SXM&format=json&preview");
    eq([Object.keys(k).includes("csv"), Object.keys(k).includes("lines"), k.csv.split("\n").slice(1, 3)], [true, false, j.lines], "format=json is unchanged and carries the same rows");
    const [s3, ct, t] = await get("gpu=H100_SXM&preview");
    eq([s3, /text\/csv/.test(ct), t.split("\n")[1]], [200, true, j.lines[0]], "the default is still raw CSV");
    eq((await get("gpu=all&format=lines&preview"))[2].step, "1h");
    eq([(await get("gpu=H100_SXM&format=xml&preview"))[0], (await get("gpu=all&format=lines&days=31"))[0]], [400, 400], "an unknown format and too many days are refused");
    eq((await handle(new Request("https://flopx.xyz/v1/export?gpu=H100_SXM&format=lines", { headers: h }), { DB: x402Db() })).status, 402, "without preview it is paid, as before");
  }],
  ["/v1/export as JSON stays under 1 MB: the oldest rows go, the newest stay, days says what is covered", async () => {
    const now = Date.now(), HOUR = 3_600_000, GPUS = Array.from({ length: 40 }, (_, i) => "GPU_" + String(i).padStart(2, "0"));
    const rows = []; // 40 GPUs, hourly, 30 days: 28,800 rows, well past the cap
    for (let h = 30 * 24; h >= 1; h--) for (const gpu of GPUS) rows.push({ gpu, ts: Math.floor((now - h * HOUR) / HOUR) * HOUR, idx: 12.3456, min: 10.1234, max: 16.6611, providers: 3, offers: 127, available: 96 });
    const st = { bind() { return st; }, first: async () => null, all: async () => ({ results: rows }), run: async () => ({}) };
    const env = { DB: { prepare: () => st, batch: async () => [] } }, h = { "sec-fetch-site": "same-origin" };
    for (const fmt of ["lines", "json"]) {
      const r = await handle(new Request(`https://flopx.xyz/v1/export?gpu=all&format=${fmt}&preview`, { headers: h }), env), text = await r.text(), j = JSON.parse(text);
      ok(text.length < 1_000_000 && text.length > 700_000, fmt + ": " + text.length + " bytes, under 1 MB and not cut more than needed");
      const got = fmt === "lines" ? j.lines : j.csv.trim().split("\n").slice(1);
      eq([j.rows, got.length < rows.length, j.rows === got.length], [got.length, true, true], fmt + ": rows counts what is really there");
      ok(got[got.length - 1].startsWith(new Date(rows[rows.length - 1].ts).toISOString()), fmt + ": the newest row is kept");
      ok(j.days >= 1 && j.days < 30 && new Date(got[0].slice(0, 24)).getTime() >= now - j.days * 24 * HOUR - HOUR, fmt + ": days is lowered to what the answer covers");
    }
    const small = { DB: { prepare: () => ({ bind() { return this; }, first: async () => null, all: async () => ({ results: rows.slice(-500) }), run: async () => ({}) }), batch: async () => [] } };
    const s = await (await handle(new Request("https://flopx.xyz/v1/export?gpu=all&format=lines&preview", { headers: h }), small)).json();
    eq([s.rows, s.days], [500, 30], "an answer under the cap is left whole");
    const csv = await (await handle(new Request("https://flopx.xyz/v1/export?gpu=all&preview", { headers: h }), env)).text();
    eq(csv.trim().split("\n").length, rows.length + 1, "raw CSV is not cut: the cap is for JSON only");
  }],
  ["/v1/export days: a shorter window, refused before any payment when it is not 1 to 30", async () => {
    const env = { DB: x402Db() }, h = { "sec-fetch-site": "same-origin" };
    for (const d of ["0", "31", "7.5", "abc", "-1"]) eq((await handle(new Request(`https://flopx.xyz/v1/export?gpu=all&format=json&days=${d}`, { headers: h }), env)).status, 400);
    eq((await handle(new Request("https://flopx.xyz/v1/export?gpu=all&days=90", { headers: h }), env)).status, 402);
    const r = await handle(new Request("https://flopx.xyz/v1/export?gpu=all&format=json&days=7", { headers: h }), env);
    eq(r.status, 402);
    eq(JSON.parse(atob(r.headers.get("payment-required"))).accepts[0].amount, "2000000");
  }],
);

tests.push(
  ["stats: heartbeat per run and coverage of expected runs", () => {
    eq(heartbeat([{ ts: 20, providers: '[{"ok":true},{"ok":false}]' }, { ts: 10, providers: "bad" }]), [[10, 0, 0], [20, 1, 2]]);
    eq(coverage(288, 0 + 1, 1 + 287 * 300_000), 100);
    eq(coverage(144, 1, 1 + 287 * 300_000), 50);
    eq(coverage(0, 0, 5), null);
  }],

  ["providers view: price per provider, cheapest, spread, position against the index", () => {
    const idx = { updatedAt: "t", providers: [{ id: "a", name: "A", ok: true }, { id: "b", name: "B", ok: true }, { id: "c", name: "C", ok: false }], gpus: [
      { gpu: "H100_SXM", label: "H100 SXM", index: 3, byProvider: { a: 2.4, b: 3.6 } },
      { gpu: "RTX4090", label: "RTX 4090", index: 0.4, byProvider: { a: 0.44, b: 0.4 } },
      { gpu: "B200", label: "B200", index: 9, byProvider: { b: 9 } },
      { gpu: "L40", label: "L40", index: 0, byProvider: {} },
    ] };
    const v = providersView(idx);
    eq(v.gpus.map((g) => [g.gpu, g.cheapest, g.spread]), [["H100_SXM", "a", 50], ["RTX4090", "b", 10], ["B200", null, null]]);
    eq(v.providers, [{ id: "a", name: "A", ok: true, gpus: 2, cheapestOn: 1, vsIndex: -5 }, { id: "b", name: "B", ok: true, gpus: 3, cheapestOn: 1, vsIndex: 10 }, { id: "c", name: "C", ok: false, gpus: 0, cheapestOn: 0, vsIndex: null }]);
    const H = 3_600_000;
    const s = providerSeries([{ t: 10, idx: 3, by_provider: '{"a":2,"b":4}' }, { t: 20, idx: 5, by_provider: '{"a":4}' }, { t: H + 5, idx: 4, by_provider: "bad" }], H);
    eq(s, { index: [[0, 4], [H, 4]], providers: { a: [[0, 3]], b: [[0, 4]] } });
    eq(providerSeries([{ t: 10, idx: 3, by_provider: '{"a":2}' }], 0), { index: [[10, 3]], providers: { a: [[10, 2]] } });
  }],

  ["method v3: a provider far from all the others is left out of the index", () => {
    eq(crossOutliers({ akash: 0.34, lium: 9, spheron: 16.48 }), ["akash"]);                 // the B300 case of 2026-12-05
    eq(crossOutliers({ a: 2.56, b: 2.7, c: 4.29 }), []);                                    // a normal spread stays
    eq(crossOutliers({ a: 0.34, b: 9 }), []);                                               // two providers: no way to tell which is wrong
    eq(crossOutliers({ a: 1, b: 1.1, c: 50 }), ["c"]);                                      // too dear is left out too
    eq(crossOutliers({ a: 1, b: 100, c: 1.2, d: 0.9 }), ["b"]);
    const obs = [
      { provider: "akash", gpu: "B300", price: 0.34, count: 16, available: 0 },
      { provider: "lium", gpu: "B300", price: 9, count: 10, available: 10 },
      { provider: "spheron", gpu: "B300", price: 16, count: 70, available: 60 }, { provider: "spheron", gpu: "B300", price: 17, count: 2, available: 2 },
    ];
    const [r] = smooth(computeIndex(obs), [], 1);
    eq([r.index, r.providers, r.byProvider, r.excluded], [12.75, 2, { lium: 9, spheron: 16.5 }, [{ provider: "akash", price: 0.34 }]]);
    eq([r.min, r.max, r.offers, r.available], [9, 17, 82, 72], "range, offers and availability come from the providers that stayed");
    eq(r.rawByProvider, { akash: 0.34, lium: 9, spheron: 16.5 }, "the raw provider prices keep the outlier, for the record");
    ok(!("parts" in r), "internal per-provider parts are not published");
    const [n] = smooth(computeIndex(obs.slice(1)), [], 1);
    eq([n.index, n.excluded, n.offers], [12.75, undefined, 82]);
    eq(METHOD_VERSION, 4);
  }],

  ["basket index: base 100, geometric mean, carry forward, 5% hourly cap, 24h change", () => {
    const B = [{ id: "X", label: "X", note: "", gpus: ["A", "B"] }];
    const rows = [
      { gpu: "A", t: BASE_TS - BH, v: 99 },                       // before base: ignored
      { gpu: "A", t: BASE_TS, v: 2 }, { gpu: "B", t: BASE_TS, v: 10 },
      { gpu: "A", t: BASE_TS + BH, v: 4 },                         // A capped at 2.1; B missing: carried at 10
      { gpu: "A", t: BASE_TS + 24 * BH, v: 2 }, { gpu: "B", t: BASE_TS + 24 * BH, v: 11 },
    ];
    const r = buildBaskets(rows, B);
    eq(r.base.prices, { A: 2, B: 10 });
    const b = r.baskets[0];
    eq(b.series, [[BASE_TS, 100], [BASE_TS + BH, 102.47], [BASE_TS + 24 * BH, 102.47]]); // A back to 2, B capped at 10.5
    eq([b.level, b.change24h, b.high, b.low], [102.47, 2.47, 102.47, 100]);
    eq(basketRows(r), [{ gpu: "IDX_X", label: "X", index: 102.47, min: 102.47, max: 102.47, providers: 2, available: null, basket: true }]);
    eq(buildBaskets([], B).baskets[0].level, null);
  }],

  ["basket alerts: level only, own message; baskets become oracle rows", async () => {
    const acc = { address: "0xabc", tier: "free" };
    const a = await createAlert(alertsDb(), acc, { gpu: "idx_datacenter", below: 95, webhook: "https://hooks.example.com/f" }, 1000);
    eq([a.gpu, a.below], ["IDX_DATACENTER", 95]);
    let threw = false; try { await createAlert(alertsDb(), acc, { gpu: "IDX_COMPUTE", availableAbove: 3, webhook: "https://a.example.com" }); } catch (e) { threw = e instanceof AlertError; }
    ok(threw, "no availability on a basket");
    const g = { gpu: "IDX_DATACENTER", label: "FLOPX Datacenter", index: 94.2, min: 94.2, max: 94.2, providers: 5, available: null, basket: true };
    eq(alertText({ op: "below", price: 95 }, g), "FLOPX alert · FLOPX Datacenter index: 94.20 (below 95), base 100. https://flopx.xyz/indices");
    const p = payload({ id: "al_1", op: "below", price: 95, url: "https://hooks.example.com/f" }, g, { updatedAt: "t" });
    eq([p.type, p.basket, p.level, p.condition], ["flopx.index_alert", "IDX_DATACENTER", 94.2, { below: 95 }]);
    eq(holds({ op: "below", price: 95 }, g), true);
    const pr = toPrices([g], 5_000_000)[0];
    eq([pr.gpu, String(pr.price.price), pr.price.providers, pr.price.available], ["IDX_DATACENTER", "94200000", 5, 0xffffffff]);
    eq(chatBody("https://example.com/x", "t"), null);
  }],

  ["oracle gas runway: burn rate from samples, top-up restarts the window", () => {
    const H = 3_600_000;
    eq(gasRunway([{ at: 0, eth: 0.0036 }, { at: 12 * H, eth: 0.0031 }]), { perDay: 0.001, daysLeft: 3.1 });
    eq(gasRunway([{ at: 0, eth: 0.001 }, { at: H, eth: 0.0009 }]), { perDay: null, daysLeft: null });           // under 3 hours
    eq(gasRunway([{ at: 0, eth: 0.001 }, { at: 5 * H, eth: 0.0005 }, { at: 6 * H, eth: 0.02 }, { at: 12 * H, eth: 0.0195 }]), { perDay: 0.002, daysLeft: 9.7 });
    eq(gasRunway([]), { perDay: null, daysLeft: null });
  }],

  ["alerts accept only public https webhooks", () => {
    eq(checkWebhook("https://hooks.example.com/x?y=1"), "https://hooks.example.com/x?y=1");
    for (const bad of ["http://example.com/x", "https://localhost/x", "https://127.0.0.1/x", "https://[::1]/x", "https://printer.local/x",
      "https://a:b@example.com/", "https://example.com:8443/", "https://intranet/x", "not a url"]) {
      let threw = false; try { checkWebhook(bad); } catch (e) { threw = e instanceof AlertError; }
      ok(threw, "should refuse " + bad);
    }
  }],

  ["alerts sign the body with HMAC-SHA256", async () => {
    // RFC 4231 test case 2
    eq(await sign("Jefe", "what do ya want for nothing?"), "sha256=5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843");
  }],

  ["createAlert validates and respects the tier limit", async () => {
    const acc = { address: "0xabc", tier: "free" };
    const a = await createAlert(alertsDb(), acc, { gpu: "h100_sxm", below: 2.5, webhook: "https://hooks.example.com/f" }, 1000);
    eq([a.gpu, a.below, a.armed, a.active], ["H100_SXM", 2.5, true, true]);
    ok(/^al_[0-9a-f]{16}$/.test(a.id) && /^whsec_[0-9a-f]{48}$/.test(a.secret), "id and secret");
    const bad = async (body, db = alertsDb()) => { try { await createAlert(db, acc, body); return false; } catch (e) { return e instanceof AlertError; } };
    ok(await bad({ gpu: "NOPE", below: 1, webhook: "https://a.example.com" }), "unknown gpu");
    ok(await bad({ gpu: "H200", below: 1, above: 2, webhook: "https://a.example.com" }), "both below and above");
    ok(await bad({ gpu: "H200", webhook: "https://a.example.com" }), "no price");
    ok(await bad({ gpu: "H200", below: -1, webhook: "https://a.example.com" }), "negative price");
    ok(await bad({ gpu: "H200", below: 1, webhook: "https://a.example.com" }, alertsDb([], 5)), "free tier limit 5");
  }],

  ["checkAlerts fires once on crossing, re-arms when the condition clears", async () => {
    const idx = { updatedAt: "2026-12-04T13:00:00.000Z", method: 2, gpus: [{ gpu: "H100_SXM", label: "H100 SXM", index: 2.4, min: 2, max: 3, providers: 3, available: 9 }] };
    const base = { owner: "0xabc", gpu: "H100_SXM", url: "https://hooks.example.com/f", secret: "s", active: 1, fires: 0, fails: 0 };
    const rows = [
      { ...base, id: "al_due", op: "below", price: 2.5, armed: 1 },   // true and armed: fires
      { ...base, id: "al_done", op: "below", price: 2.5, armed: 0 },  // true but already fired: quiet
      { ...base, id: "al_clear", op: "above", price: 3, armed: 0 },   // false and disarmed: re-arm
      { ...base, id: "al_other", gpu: "B300", op: "below", price: 1, armed: 1 }, // GPU not in index: skipped
    ];
    const calls = [];
    const fetchFn = async (url, init) => { calls.push({ url, init }); return new Response(null, { status: 204 }); };
    const db = alertsDb(rows);
    const r = await checkAlerts(db, fetchFn, idx, 5000);
    eq(r, { sent: 1, failed: 0, rearmed: 1 });
    eq(calls.length, 1);
    const body = JSON.parse(calls[0].init.body);
    eq([body.alert, body.gpu, body.index, body.condition], ["al_due", "H100_SXM", 2.4, { below: 2.5 }]);
    eq(calls[0].init.headers["x-flopx-signature"], await sign("s", calls[0].init.body));
    eq(db.log.map((st) => st.args.at(-1)), ["al_clear", "al_due"]);
    ok(db.log[1].sql.includes("armed = 0"), "fired alert is disarmed");
    eq(holds({ op: "above", price: 3 }, { index: 3 }), true);
  }],

  ["availability alerts: count conditions, unknown availability is skipped", async () => {
    const g = { gpu: "B200", label: "B200", index: 9.5, available: 8 };
    eq([holds({ op: "available_above", price: 8 }, g), holds({ op: "available_above", price: 9 }, g), holds({ op: "available_below", price: 8 }, g), holds({ op: "available_below", price: 9 }, g)], [true, false, false, true]);
    eq(holds({ op: "available_above", price: 1 }, { ...g, available: null }), null);
    eq(holds({ op: "below", price: 1 }, { ...g, index: 0 }), null);
    const acc = { address: "0xabc", tier: "free" };
    const a = await createAlert(alertsDb(), acc, { gpu: "B200", availableAbove: 8, webhook: "https://hooks.example.com/f" }, 1000);
    eq([a.availableAbove, a.target], [8, "json"]);
    const bad = async (body) => { try { await createAlert(alertsDb(), acc, body); return false; } catch (e) { return e instanceof AlertError; } };
    ok(await bad({ gpu: "B200", availableAbove: 2.5, webhook: "https://a.example.com" }), "whole GPUs only");
    ok(await bad({ gpu: "B200", availableAbove: 0, webhook: "https://a.example.com" }), "at least 1");
    ok(await bad({ gpu: "B200", availableAbove: 2, below: 3, webhook: "https://a.example.com" }), "one condition");
    const idx = { updatedAt: "t", method: 2, gpus: [g, { gpu: "H200", label: "H200", index: 5, available: null }] };
    const base = { owner: "0x", url: "https://hooks.example.com/f", secret: "s", active: 1, fires: 0, fails: 0, armed: 1 };
    const calls = [];
    const r = await checkAlerts(alertsDb([{ ...base, id: "al_b", gpu: "B200", op: "available_above", price: 4 }, { ...base, id: "al_h", gpu: "H200", op: "available_above", price: 1 }]),
      async (url, init) => { calls.push(JSON.parse(init.body)); return new Response(null, { status: 200 }); }, idx);
    eq(r.sent, 1);
    eq([calls[0].type, calls[0].condition, calls[0].available], ["flopx.availability_alert", { availableAbove: 4 }, 8]);
  }],

  ["alerts go to Telegram, Discord and Slack in their own format", async () => {
    const tg = "https://api.telegram.org/bot123:ABC/sendMessage?chat_id=-100200";
    eq([targetOf(tg), targetOf("https://discord.com/api/webhooks/1/x"), targetOf("https://hooks.slack.com/services/T/B/x"), targetOf("https://example.com/x")], ["telegram", "discord", "slack", "json"]);
    const g = { gpu: "H100_SXM", label: "H100 SXM", index: 2.41, available: 12 };
    const a = { id: "al_1", op: "below", price: 2.5 };
    eq(alertText(a, g), "FLOPX alert · H100 SXM: $2.41/GPU-hour, 12 rentable now (below $2.50). https://flopx.xyz/gpu?id=H100_SXM");
    eq(payload({ ...a, url: tg }, g, {}), { chat_id: "-100200", text: alertText(a, g), disable_web_page_preview: true });
    eq(payload({ ...a, url: "https://discord.com/api/webhooks/1/x" }, g, {}).content, alertText(a, g));
    eq(payload({ ...a, url: "https://hooks.slack.com/services/T/B/x" }, g, {}), { text: alertText(a, g) });
    const acc = { address: "0xabc", tier: "free" };
    let threw = false; try { await createAlert(alertsDb(), acc, { gpu: "H100_SXM", below: 2, webhook: "https://api.telegram.org/bot1:A/sendMessage" }); } catch (e) { threw = e instanceof AlertError; }
    ok(threw, "telegram needs chat_id");
    eq((await createAlert(alertsDb(), acc, { gpu: "H100_SXM", below: 2, webhook: tg })).target, "telegram");
  }],

  ["checkAlerts keeps a failed alert armed and counts the failure", async () => {
    const idx = { updatedAt: "x", method: 2, gpus: [{ gpu: "H200", label: "H200", index: 5, min: 4, max: 6, providers: 2, available: 1 }] };
    const db = alertsDb([{ id: "al_f", owner: "0x", gpu: "H200", op: "above", price: 4, url: "https://h.example.com", secret: "s", armed: 1, active: 1, fires: 0, fails: 0 }]);
    const r = await checkAlerts(db, async () => { throw new Error("down"); }, idx);
    eq(r, { sent: 0, failed: 1, rearmed: 0 });
    ok(db.log[0].sql.includes("fails = fails + 1") && !db.log[0].sql.includes("armed = 0"), "stays armed");
    eq(db.log[0].args, [0, MAX_FAILS, "al_f"]);
  }],

  ["API alerts need a key", async () => {
    const env = { DB: stubDb() };
    eq((await handle(new Request("https://x.test/v1/alerts"), env)).status, 401);
    eq((await handle(new Request("https://x.test/v1/alerts", { method: "POST", body: "{}" }), env)).status, 401);
    eq((await handle(new Request("https://x.test/v1/alerts/al_1", { method: "DELETE" }), env)).status, 401);
    eq((await handle(new Request("https://x.test/v1/index", { method: "DELETE" }), env)).status, 405);
  }],
);

import { buildQuality, qualitySnapshot } from "../src/quality.js";
import { tokenPrices, BENCH } from "../src/tokens.js";

tests.push(
  ["computeIndex reports dropped outliers", () => {
    const [r] = computeIndex([1, 1.1, 1.2, 9, 0.1].map((price) => ({ provider: "p", gpu: "L40S", price })));
    eq([r.dropped, r.droppedSample.map((d) => d.price)], [2, [9, 0.1]]);
    eq(qualitySnapshot(5, [r]).gpus.L40S.dropped, 2);
  }],

  ["buildQuality flags single sources and counts moves", () => {
    const idx = { updatedAt: "t", method: 2, gpus: [
      { gpu: "H200", label: "H200", index: 5, min: 4, max: 6, offers: 10, available: 3, byProvider: { a: 4, b: 6 } },
      { gpu: "H100_NVL", label: "H100 NVL", index: 3, min: 3, max: 3, offers: 2, available: 0, byProvider: { a: 3 } },
    ] };
    const points = [5, 5, 6, 6, 5].map((v, i) => ({ gpu: "H200", ts: i, idx: v, providers: i === 0 ? 1 : 2 }));
    const runs = [{ ts: 1, providers: JSON.stringify([{ id: "a", name: "A", ok: true, observations: 7 }, { id: "b", name: "B", ok: false, observations: 0 }]) }];
    const q = buildQuality(idx, points, runs, { at: 1, gpus: { H200: { dropped: 1, droppedSample: [{ provider: "a", price: 40 }] } } }, 0);
    const [h200, nvl] = q.gpus;
    eq([h200.movesOver10pct24h, h200.maxMovePct24h, h200.singleSourceShare24h, h200.droppedNow, h200.spread], [2, 20, 20, 1, 1.5]);
    eq(nvl.flags, ["single source", "none rentable"]);
    eq([h200.heldNow, h200.heldShare24h, nvl.heldShare24h, q.summary.heldNow], [[], 0, null, []]);
    const held = buildQuality({ ...idx, gpus: [{ ...idx.gpus[0], held: [{ provider: "b", price: 6, since: "x" }] }, idx.gpus[1]] },
      points.map((p, i) => ({ ...p, held: i < 3 ? '{"b":1}' : i === 3 ? "{}" : null })), runs, null, 0);
    eq([held.gpus[0].heldNow, held.gpus[0].heldShare24h, held.gpus[0].flags, held.summary.heldNow], [["b"], 60, ["held price"], ["H200"]]);
    const often = buildQuality(idx, points.map((p, i) => ({ ...p, held: i < 3 ? '{"b":1}' : null })), runs, null, 0);
    eq(often.gpus[0].flags, ["often held"], "not held now, but held in most of the last 24 hours");
    eq(q.summary.singleSource, ["H100_NVL"]);
    eq(q.sources.map((s) => [s.id, s.uptime24h]), [["a", 100], ["b", 0]]);
  }],

  ["tokenPrices divides the GPU price by MLPerf throughput", () => {
    const b = BENCH.find((x) => x.model === "llama2-70b" && x.gpu === "H100_SXM");
    ok(b && b.tokensPerSec > 1000 && /mlcommons\/inference_results_v5\.[01]/.test(b.details), "H100 SXM row with a source link");
    const idx = { updatedAt: "t", gpus: [{ gpu: "H100_SXM", label: "H100 SXM", index: 2.88, available: 5, providers: 3 }, { gpu: "RTX4090", label: "RTX 4090", index: 0.3, available: 9, providers: 4 }] };
    const t = tokenPrices(idx);
    const m = t.models.find((x) => x.model === "llama2-70b");
    eq(m.gpus.map((g) => g.gpu), ["H100_SXM"], "only GPUs with both a price and a benchmark");
    eq(m.cheapest.usdPerMillionTokens, Math.round((2.88 / (b.tokensPerSec * 3600)) * 1e6 * 1e4) / 1e4);
    eq(m.cheapestByWeights.fp8.gpu, "H100_SXM");
    ok(BENCH.every((x) => x.tokensPerSec > 0 && x.systemGpus >= 1 && x.details.startsWith("https://github.com/mlcommons/")), "every row is sourced");
  }],

  ["API quality and tokens answer 503 before data", async () => {
    const env = { DB: stubDb() };
    eq((await handle(new Request("https://x.test/v1/quality"), env)).status, 503);
    eq((await handle(new Request("https://x.test/v1/tokens"), env)).status, 503);
  }],
);

import { rawRecord, parseRaw, encodeAnchor, decodeAnchor, anchorRoot, sha256 as sha256hex, recompute, lookback } from "../src/proof.js";
import { encodeFunctionData } from "viem";
import { ORACLE_ABI } from "../src/oracle.js";

tests.push(
  ["proof: raw record round-trips and keeps only indexable offers", () => {
    const obs = [{ provider: "a", gpu: "H200", price: 4, count: 8, available: 2, region: "eu" }, { provider: "a", gpu: null, price: 1 }, { provider: "b", gpu: "H200", price: 7 }];
    const s = rawRecord(1000, 2, obs);
    eq(JSON.parse(s), { v: 1, ts: 1000, method: 2, observations: [["a", "H200", 4, 8, 2], ["b", "H200", 7, null, null]] });
    eq(parseRaw(s).observations, [{ provider: "a", gpu: "H200", price: 4, count: 8, available: 2 }, { provider: "b", gpu: "H200", price: 7 }]);
  }],

  ["proof: anchor rides after push() calldata and decodes back", async () => {
    const root = await anchorRoot([{ ts: 1, hash: "aa" }, { ts: 2, hash: "bb" }]);
    eq(root, await sha256hex("1:aa\n2:bb"));
    const call = encodeFunctionData({ abi: ORACLE_ABI, functionName: "push", args: [[], []] });
    const a = decodeAnchor(call + encodeAnchor(root, 1796380000000, 1796383300000));
    eq([a.root, a.from, a.to, a.calldata], [root, 1796380000000, 1796383300000, call]);
    eq(decodeAnchor(call), null, "plain push has no anchor");
  }],

  ["proof: recompute matches the collector pipeline (computeIndex + smooth)", async () => {
    const h = 60_000, t0 = 10 * 3_600_000;
    const runs = [
      [t0 - 10 * h, [{ provider: "a", gpu: "H200", price: 4 }, { provider: "b", gpu: "H200", price: 6 }]],
      [t0 - 5 * h, [{ provider: "a", gpu: "H200", price: 4 }, { provider: "b", gpu: "H200", price: 6 }]],
      [t0, [{ provider: "a", gpu: "H200", price: 4 }, { provider: "b", gpu: "H200", price: 9 }]],
    ];
    const raws = runs.map(([ts, o]) => rawRecord(ts, 2, o));
    const db = stubDb({ all: runs.slice(0, 2).map(([ts, o]) => ({ gpu: "H200", ts, by_provider: JSON.stringify(computeIndex(o)[0].byProvider), raw_provider: JSON.stringify(computeIndex(o)[0].byProvider) })) });
    const live = await smoothRun(db, { at: t0, providers: [], rows: computeIndex(runs[2][1]) });
    const again = recompute(raws[2], raws.slice(0, 2));
    eq([again[0].index, again[0].byProvider, again[0].min, again[0].max], [live.rows[0].index, live.rows[0].byProvider, live.rows[0].min, live.rows[0].max]);
    eq(again[0].index, 5, "b's one-off 9 smoothed to 6");
  }],
);

import { verifyExact, chargeExact, authId, USDG_DOMAIN, AUTH_TYPES } from "../src/x402exact.js";

/** Sign an EIP-3009 authorization like an x402 client would. */
async function signAuth(account, over = {}) {
  const now = Math.floor(Date.now() / 1000);
  const authorization = { from: account.address, to: PAY_TO, value: "20000", validAfter: String(now - 60), validBefore: String(now + 600), nonce: "0x" + "ab".repeat(32), ...over };
  const signature = await account.signTypedData({ domain: USDG_DOMAIN, types: AUTH_TYPES, primaryType: "TransferWithAuthorization",
    message: { ...authorization, value: BigInt(authorization.value), validAfter: BigInt(authorization.validAfter), validBefore: BigInt(authorization.validBefore) } });
  return { authorization, signature };
}

/** Fake Robinhood Chain RPC for settlement. */
function chainStub({ used = false, status = "0x1" } = {}) {
  const sent = [];
  const fetchFn = async (_url, init) => {
    const { method, params } = JSON.parse(init.body);
    if (method === "eth_sendRawTransaction") sent.push(params[0]);
    const result = {
      eth_call: "0x" + (used ? "1" : "0").padStart(64, "0"),
      eth_getTransactionCount: "0x5", eth_gasPrice: "0x1312d00",
      eth_sendRawTransaction: "0x" + "cd".repeat(32),
      eth_getTransactionReceipt: { status, blockNumber: "0x10", logs: [] },
      eth_blockNumber: "0x100", eth_getLogs: [],
    }[method];
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result }), { headers: { "content-type": "application/json" } });
  };
  return { fetchFn, sent };
}

tests.push(
  ["x402 exact: parses a standard payment payload and checks the EIP-712 signature", async () => {
    const acct = privateKeyToAccount("0x" + "11".repeat(32));
    const p = await signAuth(acct);
    const parsed = parsePayment(btoa(JSON.stringify({ x402Version: 2, accepted: { scheme: "exact" }, payload: p })));
    eq(parsed.kind, "exact");
    eq(await verifyExact(parsed), acct.address.toLowerCase());
    const bad = async (over, msg) => { const q = parsePayment(JSON.stringify({ payload: await signAuth(acct, over) })); try { await verifyExact(q); return false; } catch (e) { return e instanceof PaymentError && msg.test(e.message); } };
    ok(await bad({ to: "0x000000000000000000000000000000000000dEaD" }, /must pay/), "wrong payTo");
    ok(await bad({ value: "19999" }, /below the price/), "too little");
    ok(await bad({ validBefore: String(Math.floor(Date.now() / 1000) + 5) }, /expire/), "about to expire");
    const forged = { ...parsed, authorization: { ...parsed.authorization, value: "999999" } };
    let threw = false; try { await verifyExact(forged); } catch (e) { threw = e instanceof PaymentError; } ok(threw, "changed value breaks the signature");
  }],

  ["x402 exact: settles once, credits the value, charges the price", async () => {
    const acct = privateKeyToAccount("0x" + "22".repeat(32));
    const pay = parsePayment(JSON.stringify({ payload: await signAuth(acct, { value: "100000" }) }));
    const db = x402Db(), chain = chainStub();
    const r = await chargeExact(db, chain.fetchFn, pay, { relayerKey: "33".repeat(32) });
    eq([r.payer, r.credited, r.balanceMicro, r.tx, chain.sent.length], [acct.address.toLowerCase(), 100000, 80000, "0x" + "cd".repeat(32), 1]);
    ok(db.pays.has(authId(pay.authorization)), "stored under from + nonce");
    const again = await chargeExact(db, chain.fetchFn, pay, { relayerKey: "33".repeat(32) });
    eq([again.credited, again.balanceMicro, chain.sent.length], [0, 60000, 1], "same authorization: no second settlement, spends the credit");
  }],

  ["x402 exact: a dearer tool is charged its own price, and a smaller authorization is refused", async () => {
    const acct = privateKeyToAccount("0x" + "55".repeat(32));
    const db = x402Db(), chain = chainStub();
    const pay = parsePayment(JSON.stringify({ payload: await signAuth(acct, { value: "500000" }) }));
    const r = await chargeExact(db, chain.fetchFn, pay, { relayerKey: "33".repeat(32), price: 500000 });
    eq([r.credited, r.balanceMicro, chain.sent.length], [500000, 0, 1], "a $0.50 export takes the whole $0.50");
    const small = parsePayment(JSON.stringify({ payload: await signAuth(acct, { value: "100000" }) }));
    let msg = ""; try { await chargeExact(x402Db(), chainStub().fetchFn, small, { relayerKey: "33".repeat(32), price: 500000 }); } catch (e) { msg = e.message; }
    ok(/below the price \(500000/.test(msg), msg);
    eq(paymentRequired("https://x/v1/export?gpu=all", null, { exact: true, priceMicro: 2000000 }).accepts[0], { scheme: "exact", network: "eip155:4663", amount: "2000000", asset: "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168", payTo: "0x363f561a75cDE69E15306792c217a9c443c1caFe", maxTimeoutSeconds: 600, extra: { name: "Global Dollar", version: "1", decimals: 6, priceUsd: 2 } });
  }],

  ["x402 exact: an authorization used elsewhere is refused", async () => {
    const acct = privateKeyToAccount("0x" + "44".repeat(32));
    const pay = parsePayment(JSON.stringify({ payload: await signAuth(acct) }));
    let msg = ""; try { await chargeExact(x402Db(), chainStub({ used: true }).fetchFn, pay, { relayerKey: "33".repeat(32) }); } catch (e) { msg = e.message; }
    ok(/already used on-chain/.test(msg), msg);
  }],

  ["x402 402 offers exact first only when the relayer is on", () => {
    eq(paymentRequired("https://x/v1/ask", null, { exact: true }).accepts.map((a) => a.scheme), ["exact", "flopx-transfer"]);
    eq(paymentRequired("https://x/v1/ask", null, { exact: true }).accepts[0].extra.name, "Global Dollar");
    eq(paymentRequired("https://x/v1/ask", null).accepts.map((a) => a.scheme), ["flopx-transfer"]);
  }],
);

/** Fake chain with XFLOP burns: txs = { hash: {from, to, value(bigint, wei), ts} } */
const burnRpc = (txs) => { let last = null; return async (_u, o) => {
  const b = JSON.parse(o.body); if (txs[b.params[0]]) last = txs[b.params[0]]; const t = txs[b.params[0]] ?? (b.method === "eth_getBlockByNumber" ? last : null);
  const p64 = (a) => "0x" + a.toLowerCase().replace(/^0x/, "").padStart(64, "0");
  if (b.method === "eth_getTransactionReceipt") return Response.json({ result: t && { status: "0x1", blockNumber: "0x20", logs: [{ address: XFLOP_TOKEN,
    topics: ["0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef", p64(t.from), p64(t.to)], data: "0x" + t.value.toString(16).padStart(64, "0") }] } });
  if (b.method === "eth_getTransactionByHash") return Response.json({ result: { from: t.from, to: XFLOP_TOKEN, value: "0x0" } });
  if (b.method === "eth_getBlockByNumber") return Response.json({ result: { timestamp: "0x" + Math.floor(t.ts / 1000).toString(16) } });
  return Response.json({ error: { message: "?" } });
}; };

tests.push(
  ["x402: pay in XFLOP by burning it to 0x…dEaD", async () => {
    const payer = privateKeyToAccount("0x" + "44".repeat(32)), from = payer.address.toLowerCase();
    const now = BURN_SINCE + 3_600_000, W = 10n ** 18n;
    const chain = burnRpc({
      [H(4)]: { from, to: DEAD, value: 1000n * W, ts: now - 60_000 },          // 1000 XFLOP burned
      [H(5)]: { from, to: DEAD, value: 1000n * W, ts: BURN_SINCE - 60_000 },   // burned before the feature
      [H(6)]: { from, to: PAY_TO, value: 1000n * W, ts: now - 60_000 },        // XFLOP sent to the wallet, not burned
    });
    const db = x402Db(), sig = (h) => payer.signMessage({ message: paymentMessage(h) }), eth = async () => 1500;
    const px = async () => 0.00002; // $ per XFLOP
    const a = await charge(db, chain, { txHash: H(4), signature: await sig(H(4)) }, eth, { now, xflopUsdFn: px });
    eq([a.payer, a.credited, a.balanceMicro], [from, 26_666, 6_666], "1000 XFLOP at $0.00002 = $0.02, credited with the 25% burn discount: $0.0267");
    const big = await charge(db, chain, { txHash: H(4), signature: await sig(H(4)) }, eth, { now, xflopUsdFn: px, price: 500_000 }).catch((e) => e);
    ok(big instanceof PaymentError && /this request costs 0.5/.test(big.message) && big.balanceMicro === 6_666, "a dearer request needs more credit");
    eq(db.pays.get(H(4)).payer, from);
    const early = await charge(db, chain, { txHash: H(5), signature: await sig(H(5)) }, eth, { now, xflopUsdFn: px }).catch((e) => e);
    ok(early instanceof PaymentError && /before XFLOP payments started/.test(early.message), "old burns do not count");
    const kept = await charge(db, chain, { txHash: H(6), signature: await sig(H(6)) }, eth, { now, xflopUsdFn: px }).catch((e) => e);
    ok(kept instanceof PaymentError && /no XFLOP burn/.test(kept.message), "only a burn pays");
    const noPrice = await charge(x402Db(), chain, { txHash: H(4), signature: await sig(H(4)) }, eth, { now }).catch((e) => e);
    ok(noPrice instanceof PaymentError && /XFLOP price unavailable/.test(noPrice.message), "no price, no credit");
  }],
  ["x402: the quote offers an XFLOP burn when the price is known", () => {
    const q = paymentRequired("https://x/v1/ask", 1500, { xflopUsd: 0.00002 });
    const x = q.accepts.find((a) => a.extra.name === "XFLOP");
    eq([x.asset.toLowerCase(), x.payTo.toLowerCase(), x.extra.burn, x.amount], [XFLOP_TOKEN, DEAD, true, (788n * 10n ** 18n).toString()], "$0.02 less 25% / $0.00002 = 750, +5%");
    eq([x.extra.discount, x.extra.priceUsd], [0.25, 0.015]);
    const ex = paymentRequired("https://x/v1/export", 1500, { xflopUsd: 0.00002, priceMicro: 500_000, description: "CSV" });
    eq([ex.accepts[0].amount, ex.resource.description, ex.accepts.find((a) => a.extra.name === "XFLOP").amount], ["500000", "CSV", (19688n * 10n ** 18n).toString()]);
    ok(/dead address/.test(q.howToPay), "explained");
    ok(!paymentRequired("https://x/v1/ask", 1500).accepts.some((a) => a.extra.name === "XFLOP"), "no price, no XFLOP option");
  }],
  ["paid tools: 402 with the XFLOP discount, free CSV preview, input checks", async () => {
    const down = async () => { throw new Error("offline"); };
    const rows = [{ gpu: "H100_SXM", ts: Date.UTC(2026, 11, 5, 6), idx: 2.88123, min: 2.56, max: 6.76, providers: 3, offers: 154, available: 99 }];
    const env = { DB: stubDb({ all: rows }) };
    const list = await (await handle(new Request("https://x.test/v1/paid"), env, down)).json();
    eq(list.tools.map((t) => [t.id, t.priceUsd, t.priceUsdInXflop]), [["ask", 0.02, 0.015], ["custom-basket", 0.1, 0.075], ["export-gpu", 0.5, 0.375], ["export-all", 2, 1.5]]);
    const need = await handle(new Request("https://x.test/v1/export?gpu=h100_sxm"), env, down);
    const body = await need.json();
    eq([need.status, body.accepts[0].amount, body.resource.url], [402, "500000", "https://x.test/v1/export?gpu=h100_sxm"]);
    ok(need.headers.get("payment-required"), "x402 header");
    const prev = await handle(new Request("https://x.test/v1/export?gpu=H100_SXM&preview"), env, down);
    eq([prev.status, prev.headers.get("content-type")], [200, "text/csv; charset=utf-8"]);
    eq(await prev.text(), "time_utc,gpu,usd_per_gpu_hour,min,max,providers,offers,rentable_now\n2026-12-05T06:00:00.000Z,H100_SXM,2.8812,2.56,6.76,3,154,99\n");
    eq((await handle(new Request("https://x.test/v1/export?gpu=NOPE"), env, down)).status, 400);
    eq((await handle(new Request("https://x.test/v1/baskets/custom?gpus=H100_SXM"), env, down)).status, 400);
    // A bare address (how x402 directories probe) shows the price; with a payment attached it is a 400 and nothing is charged.
    for (const [path, amount] of [["/v1/baskets/custom", "100000"], ["/v1/export", "500000"]]) {
      const bare = await handle(new Request("https://x.test" + path), env, down), bj = await bare.json();
      eq([bare.status, bj.accepts[0].amount, bj.resource.description.includes("before you pay"), !!bare.headers.get("payment-required")], [402, amount, true, true]);
      eq((await handle(new Request("https://x.test" + path, { headers: { "payment-signature": "e30=" } }), env, down)).status, 400);
    }
    eq((await handle(new Request("https://x.test/v1/export?preview"), env, down)).status, 400);
    eq((await handle(new Request("https://x.test/v1/baskets/custom?gpus=H100_SXM,NOPE"), env, down)).status, 400);
    const cb = await handle(new Request("https://x.test/v1/baskets/custom?gpus=H100_SXM,H200"), env, down);
    eq([cb.status, (await cb.json()).accepts[0].amount], [402, "100000"]);
  }],
  ["burn price: lower of the last swap and the hour's median", () => {
    eq(burnPriceEth([{ price_eth: 1 }, { price_eth: 2 }, { price_eth: 9 }], { price_eth: 9 }), 2, "a pump at the end does not count");
    eq(burnPriceEth([{ price_eth: 4 }, { price_eth: 6 }], { price_eth: 3 }), 3, "a dip counts");
    eq(burnPriceEth([], { price_eth: 5 }), 5, "quiet hour: last swap");
    eq(burnPriceEth([], null), null);
  }],
);

tests.push(
  ["tiers: next tier and what is missing", () => {
    eq(nextTier(0), { tier: "supporter", min: 100_000, need: 100_000 });
    eq(nextTier(250_000), { tier: "holder", min: 1_000_000, need: 750_000 });
    eq(nextTier(1_000_000).tier, "pro");
    eq(nextTier(5_000_000), null, "top tier");
    ok(LIMITS.free < LIMITS.supporter && LIMITS.supporter < LIMITS.holder && LIMITS.holder < LIMITS.pro, "limits grow with the tier");
  }],
  ["GET /v1/tiers lists every tier", async () => {
    const r = await handle(new Request("https://flopx.xyz/v1/tiers"), { DB: x402Db() }, fetch);
    const j = await r.json();
    eq(j.tiers.map((t) => [t.tier, t.minXflop, t.requestsPerMinute]), [["anon", null, 60], ["free", 0, 120], ["supporter", 100_000, 300], ["holder", 1_000_000, 600], ["pro", 5_000_000, 1200]]);
  }],
);

tests.push(
  ["verda adapter (pending): cheapest location, per GPU, CC skipped", () => {
    const fx = [
      { gpu: { description: "8x H100 SXM5 80GB", number_of_gpus: 8 }, gpu_memory: { size_in_gigabytes: 640 }, price_per_hour: "44.5", location_prices: [{ price_per_hour: "44.5" }, { price_per_hour: "40" }] },
      { gpu: { description: "1x B200 CC SXM6 180GB", number_of_gpus: 1 }, gpu_memory: { size_in_gigabytes: 180 }, price_per_hour: "11", location_prices: [] },
      { gpu: { description: "", number_of_gpus: 0 }, price_per_hour: "1" },
    ];
    eq(verda.parse(fx), [{ provider: "verda", gpu: "H100_SXM", price: 5, count: 8 }]);
    eq(verda.parse(null), []);
  }],
);

tests.push(
  ["report: period ends at a UTC midnight and never in the future", () => {
    const now = Date.UTC(2026, 11, 6, 9, 30), D = 86_400_000;
    eq(reportPeriod(null, null, now), { from: Date.UTC(2026, 11, 6) - 7 * D, to: Date.UTC(2026, 11, 6), days: 7 });
    eq(reportPeriod("2026-12-04", "2", now), { from: Date.UTC(2026, 11, 2), to: Date.UTC(2026, 11, 4), days: 2 });
    eq(reportPeriod("2027-01-01", "99", now).to, Date.UTC(2026, 11, 6), "a future day is cut to today");
    eq(reportPeriod("2027-01-01", "99", now).days, 30);
    eq(reportPeriod("yesterday", 7, now), null);
  }],
  ["report: same-marketplace move, not the index move, decides up and down", () => {
    const o = { from: 0, to: 7 * 86_400_000, days: 7, runs: 2000, names: { akash: "Akash", lium: "Lium", spheron: "Spheron" } };
    const agg = [
      { gpu: "H100_SXM", n: 2000, lo: 2.5, hi: 2.9, rentable: 0.104 },
      { gpu: "B300", n: 1900, lo: 9, hi: 12.8, rentable: 1 },
      { gpu: "RTX4090", n: 2000, lo: 0.4, hi: 0.4, rentable: null },
      { gpu: "NOT_A_GPU", n: 1, lo: 1, hi: 1, rentable: null },
    ];
    const row = (gpu, ts, idx, offers = 10, available = 5) => ({ gpu, ts, idx, offers, available });
    const E = o.to - 1000, mid = 3 * 86_400_000, p = (gpu, provider, ts, price) => ({ gpu, provider, ts, price });
    const first = [row("H100_SXM", 1000, 2.56), row("B300", 2000, 9), row("RTX4090", 1000, 0.4)];
    const last = [row("H100_SXM", E, 2.88), row("B300", E, 12.74), row("RTX4090", E, 0.4, 10, null)];
    const pFirst = [p("H100_SXM", "akash", 1000, 2.56), p("H100_SXM", "lium", mid, 2.88), p("H100_SXM", "spheron", mid, 4.5), p("B300", "lium", 2000, 9), p("B300", "spheron", E, 16.5), p("RTX4090", "akash", 1000, 0.4), p("B300", "akash", 2000, 0.35)];
    const pLast = [p("H100_SXM", "akash", E, 2.56), p("H100_SXM", "lium", E, 2.88), p("H100_SXM", "spheron", E, 4.5), p("B300", "lium", E, 11.7), p("B300", "spheron", E, 16.5), p("RTX4090", "akash", E, 0.4), p("B300", "akash", mid, 0.34)];
    const r = buildReport(agg, first, last, pFirst, pLast, o);
    eq(r.gpus.map((g) => g.gpu), ["B300", "H100_SXM", "RTX4090"], "dearest first, unknown GPU dropped");
    const h = r.gpus[1];
    eq([h.change, h.likeForLike, h.joined], [12.5, 0, ["Lium", "Spheron"]], "index rose only because sources joined");
    eq(h.rentable, 10.4);
    eq([r.up, r.down, r.scarce], [["B300"], [], ["H100_SXM"]]);
    eq(r.gpus[0].sameSource, [{ provider: "lium", name: "Lium", first: 9, last: 11.7, change: 30, since: 2000, until: E }], "a marketplace with one reading is not compared");
    ok(r.summary[0].includes("B300 +30.0% (Lium $9.00 → $11.70)"), r.summary[0]);
    ok(r.summary.some((s) => s.includes("H100 SXM (10% of listed units free")), "scarce line");
    eq(r.gpus[0].left, ["Akash"], "gone before the end: named, not compared");
    eq(r.covered.complete, true);
    eq(buildReport([], [], [], [], [], o).summary, ["No index runs in this period."]);
  }],
  ["GET /v1/report rejects a bad day", async () => {
    const r = await handle(new Request("https://flopx.xyz/v1/report?to=soon"), { DB: x402Db() }, fetch);
    eq(r.status, 400);
  }],
  ["oracle tracking: the contract's price is rebuilt from the push log and held against every run", () => {
    const M = 60_000, t0 = Date.UTC(2026, 11, 7, 12), now = t0 + 60 * M;
    const run = (min, idx, gpu = "H200") => ({ gpu, ts: t0 + min * M + 12_000, idx });
    // H200: flat at 5, jumps 10% at :20 and the push that should follow never lands; it lands at :32 with the :30 run.
    const points = [run(-10, 5), run(0, 5), run(5, 5), run(10, 5), run(15, 5), run(20, 5.5), run(25, 5.5), run(30, 5.5), run(35, 5.5), run(40, 5.55),
      run(-10, 1, "L40"), run(0, 1, "L40"), run(5, 1.01, "L40"), run(10, 1.019, "L40"), run(15, 1.0201, "L40")];
    const push = (min, carried) => ({ to_ts: t0 + carried * M + 12_000, at: t0 + min * M });
    const pushes = [push(-8, -10), push(32, 30), push(90, 85)]; // the last one is after "now": not seen
    const t = buildTracking(points, pushes, [{ gpu: "H200", label: "H200 SXM" }, { gpu: "L40", label: "L40" }, { gpu: "NONE", label: "None" }], now, 1);
    const [h200, l40] = t.gpus;
    eq([h200.gpu, h200.runs, h200.withinPct, h200.worstPct, h200.worstAt, h200.longestOverMinutes], ["H200", 9, 66.67, 10, new Date(t0 + 20 * M + 12_000).toISOString(), 15],
      "over at :20, :25, :30 (the push lands at :32), back within from :35");
    eq([l40.runs, l40.withinPct, l40.worstPct, l40.longestOverMinutes], [4, 75, 2.01, 5], "exactly 2% is not within: the promise is a push at 2% or more");
    eq(t.gpus.length, 2, "a GPU with no runs is not reported");
    eq([t.summary.runs, t.summary.withinPct, t.summary.pushes, t.summary.longestWaitMinutes, t.summary.heartbeatKept], [13, 69.23, 2, 40, true]);
    eq(t.summary.worst, { gpu: "H200", label: "H200 SXM", pct: 10, at: new Date(t0 + 20 * M + 12_000).toISOString() });
    eq(t.promise, { deviationPct: 2, heartbeatMinutes: 60 });
    const late = buildTracking(points, [push(-8, -10)], [{ gpu: "H200", label: "H200 SXM" }], t0 + 70 * M, 1);
    eq([late.summary.longestWaitMinutes, late.summary.heartbeatKept], [78, false], "the wait still running counts against the heartbeat");
    const none = buildTracking(points, [], [{ gpu: "H200", label: "H200 SXM" }], now, 1);
    eq([none.gpus, none.summary.withinPct, none.summary.heartbeatKept, none.summary.longestWaitMinutes], [[], null, null, null], "no push log: nothing claimed");
    eq(failuresIn(null, 0, now), { loggedSince: null, count: null, last: null }, "before the log existed the count is unknown, not zero");
    eq(failuresIn({ since: t0, list: [{ at: t0 - M, error: "old" }, { at: t0 + M, error: "rate limited" }] }, t0, now), { loggedSince: new Date(t0).toISOString(), count: 1, last: { at: new Date(t0 + M).toISOString(), error: "rate limited" } });
  }],
  ["usage: a request may name its product with ?src=, and only listed names are kept", async () => {
    const req = (q, h = { "user-agent": "curl/8" }) => new Request("https://flopx.xyz/v1/check?gpu=RTX4090&price=0.45" + q, { headers: h });
    eq([source(req("")), source(req("&src=")), source(req("&src=TensorGrid")), source(req("&src=idlex")), source(req("&src=<script>")), source(req("&src=" + "a".repeat(500)))],
      [null, null, "tensorgrid", "idlex", "other", "other"], "an unlisted name cannot become a row of its own");
    const t = Date.UTC(2026, 11, 19, 12, 0, 0), seen = [];
    const db = { prepare: (sql) => ({ bind: (...a) => ({ run: async () => { seen.push([sql.includes("api_src") ? "src" : "hits", ...a]); } }) }) };
    await countHit(db, req("&src=tensorgrid"), t);
    await countHit(db, req(""), t);
    await countHit(db, req("&src=tensorgrid", { "user-agent": "curl flopx-check" }), t);
    eq(seen, [["hits", "2026-12-19", "/v1/check", "program"], ["src", "2026-12-19", "tensorgrid", "/v1/check"], ["hits", "2026-12-19", "/v1/check", "program"], ["hits", "2026-12-19", "/v1/check", "check"]],
      "the product counter is extra, and our own checks do not feed it");
    const b = bySource([{ day: "2026-12-19", src: "idlex", path: "/v1/index", n: 3 }, { day: "2026-12-20", src: "idlex", path: "/v1/index", n: 4 }, { day: "2026-12-20", src: "attesta", path: "/v1/check", n: 20 }]);
    eq(b.map((x) => [x.src, x.total]), [["attesta", 20], ["idlex", 7]]);
    eq(b[1].days, { "2026-12-19": 3, "2026-12-20": 4 });
  }],
  ["usage: a request becomes a day, an endpoint and one of five kinds, and nothing else", async () => {
    eq(["/v1/index", "/v1/index/", "/v1/history/H100_SXM", "/v1/raw/1796630712699", "/v1/anchors/ab12", "/badge/H100_SXM.svg", "/v1/token/supply/total", "/v1/status/history"].map(endpoint),
      ["/v1/index", "/v1/index", "/v1/history/{gpu}", "/v1/raw/{ts}", "/v1/anchors/{root}", "/badge/{gpu}", "/v1/token/supply/total", "/v1/status/history"]);
    eq(["/", "/cloud", "/health", "/v1/../etc/passwd", "/v1/" + "a".repeat(60), "/v1/Index?x=<script>"].map(endpoint), [null, null, null, "other", "other", "other"], "pages are not the API; odd paths cannot become counter names");
    const req = (h = {}, method = "GET", path = "/v1/index") => new Request("https://flopx.xyz" + path, { method, headers: h });
    const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36";
    eq([
      callerKind(req({ "user-agent": UA, referer: "https://flopx.xyz/cloud", "sec-fetch-mode": "cors" })),
      callerKind(req({ "user-agent": UA, origin: "https://example.com", "sec-fetch-mode": "cors" })),
      callerKind(req({ "user-agent": UA, "accept-language": "en" })),
      callerKind(req({ "user-agent": "Mozilla/5.0 (compatible; GPTBot/1.2; +https://openai.com/gptbot)" })),
      callerKind(req({ "user-agent": "curl/8.9.1" })),
      callerKind(req({ "user-agent": "python-httpx/0.27" })),
      callerKind(req({})),
      callerKind(req({ "user-agent": UA })),                        // says it is a browser, sends nothing a browser sends
      callerKind(req({ "user-agent": "curl/8.9.1 flopx-check", referer: "https://flopx.xyz/" })),
      callerKind(req({ referer: "https://flopx.xyz.evil.example/" })), // not our host
    ], ["site", "browser", "browser", "bot", "program", "program", "program", "program", "check", "program"]);
    const t = Date.UTC(2026, 11, 7, 23, 59, 59);
    eq(hit(req({ "user-agent": "curl/8" }), t), { day: "2026-12-07", path: "/v1/index", kind: "program" });
    eq([hit(req({}, "OPTIONS"), t), hit(req({}, "GET", "/cloud"), t)], [null, null], "a preflight or a page is not counted");
    const seen = [];
    const db = { prepare: (sql) => ({ bind: (...a) => ({ run: async () => { seen.push([sql.includes("ON CONFLICT(day, path, kind) DO UPDATE SET n = n + 1"), ...a]); } }) }) };
    await countHit(db, req({ "user-agent": "curl/8" }, "POST", "/v1/ask"), t);
    await countHit(db, req({}, "GET", "/cloud"), t);
    await countHit({ prepare: () => { throw new Error("db down"); } }, req({}), t).catch(() => seen.push("threw"));
    eq(seen, [[true, "2026-12-07", "/v1/ask", "program"]], "a database that is down does not break the answer");
    const s = summarize([
      { day: "2026-12-07", path: "/v1/index", kind: "site", n: 40 }, { day: "2026-12-07", path: "/v1/index", kind: "program", n: 7 },
      { day: "2026-12-07", path: "/v1/index", kind: "check", n: 30 }, { day: "2026-12-08", path: "/v1/cloud", kind: "bot", n: 2 }, { day: "2026-12-08", path: "/v1/cloud", kind: "weird", n: 9 },
    ]);
    eq(s.total, { total: 49, site: 40, browser: 0, bot: 2, program: 7, checks: 30 }, "our own checks and unknown kinds are not use");
    eq(s.days.map((d) => [d.day, d.total, d.checks]), [["2026-12-07", 47, 30], ["2026-12-08", 2, 0]]);
    eq(s.endpoints.map((e) => [e.path, e.total]), [["/v1/index", 47], ["/v1/cloud", 2]]);
  }],
  ["cloud: the on-demand Linux meter of a VM size, divided by its GPUs, against the index", async () => {
    const item = (o) => ({ type: "Consumption", unitOfMeasure: "1 Hour", productName: "Virtual Machines NDsr H100 v5 Series", meterName: "ND96isrH100v5", retailPrice: 98.32, effectiveStartDate: "2023-12-01T00:00:00Z", ...o });
    eq(onDemand([item({ meterName: "ND96isrH100v5 Spot", retailPrice: 18.17 }), item({ productName: "Virtual Machines NDsr H100 v5 Series Windows", retailPrice: 102.7 }), item({ meterName: "ND96isrH100v5 Low Priority", retailPrice: 19.66 }), item({})]),
      { price: 98.32, since: "2023-12-01" }, "spot, low priority and Windows meters are not the list price");
    eq(onDemand([item({}), item({ retailPrice: 99 })]), null, "two candidates: no number rather than a guess");
    eq(onDemand([item({ type: "Reservation" })]), null);
    eq(onDemand([]), null);
    const asked = [];
    const fake = async (url) => {
      asked.push(decodeURIComponent(url));
      if (url.includes("ND96isr_H100_v5")) return { ok: true, json: async () => ({ Items: [item({})] }) };
      if (url.includes("NC24ads_A100_v4")) return { ok: true, json: async () => ({ Items: [item({ meterName: "NC24ads_A100_v4", productName: "NCads A100 v4 Series Linux", retailPrice: 3.673, effectiveStartDate: null })] }) };
      if (url.includes("ND96amsr")) return { ok: false, json: async () => ({}) };
      throw new Error("network");
    };
    const list = await fetchList(fake, 1000);
    eq([asked.length, asked.every((u) => u.includes("armRegionName eq 'eastus'") && u.includes("priceType eq 'Consumption'"))], [SIZES.length, true]);
    eq(list, { at: 1000, region: "eastus", sizes: { Standard_ND96isr_H100_v5: { price: 98.32, since: "2023-12-01" }, Standard_NC24ads_A100_v4: { price: 3.673, since: null } } }, "a size that fails or is not priced is left out");
    const idx = { updatedAt: "2026-12-07T10:00:00.000Z", gpus: [
      { gpu: "H100_SXM", label: "H100 SXM", index: 2.88, providers: 3, available: 68 },
      { gpu: "A100_PCIE", label: "A100 PCIe 80GB", index: 1.18, providers: 2 },
      { gpu: "A100_SXM", label: "A100 SXM 80GB", index: 1.49, providers: 3, available: 127 }, // no list price read: not compared
      { gpu: "RTX4090", label: "RTX 4090", index: 0.4, providers: 4, available: 200 },      // no such GPU in the cloud table
    ] };
    const c = buildCloud(idx, list);
    eq(c.gpus.map((g) => [g.gpu, g.index, g.cloud.perGpuHour, g.times, g.lowerPct, g.available]), [["H100_SXM", 2.88, 12.29, 4.3, 76.6, 68], ["A100_PCIE", 1.18, 3.673, 3.1, 67.9, null]]);
    eq([c.gpus[0].cloud.vmPerHour, c.gpus[0].cloud.gpus, c.gpus[0].cloud.priceSince, c.listReadAt], [98.32, 8, "2023-12-01", "1970-01-01T00:00:01.000Z"]);
    eq([buildCloud(idx, null).gpus, buildCloud(null, list).gpus], [[], []], "no list or no index: nothing compared");
  }],
  ["volatility: ranges and hourly moves from complete hours of the current method", () => {
    const H = 3_600_000, end = METHOD_SINCE + 30 * H, now = end + 20 * 60_000;
    const cat = [{ id: "FLAT", label: "Flat" }, { id: "STEP", label: "Step" }, { id: "GONE", label: "Gone" }, { id: "NEW", label: "New" }];
    const rows = [];
    for (let i = -5; i <= 30; i++) { // hours before METHOD_SINCE and the hour in progress must be ignored
      const t = METHOD_SINCE + i * H;
      rows.push({ gpu: "FLAT", t, v: i < 0 || i === 30 ? 99 : 2 });
      if (i !== 12) rows.push({ gpu: "STEP", t, v: i < 10 ? 1 : i < 28 ? 1.1 : 1.21 }); // a hole at hour 12
      if (i < 20) rows.push({ gpu: "GONE", t, v: 5 });
      if (i >= 27) rows.push({ gpu: "NEW", t, v: 3 });
    }
    const v = buildVolatility(rows, cat, now, 7);
    eq([v.from, v.to, v.hours], [new Date(METHOD_SINCE).toISOString(), new Date(end).toISOString(), 30], "the window starts with the method, ends with the last complete hour");
    eq(v.gpus.map((g) => g.gpu), ["STEP", "FLAT", "NEW"], "most moved in 24 hours first; a GPU with no price lately is left out");
    const [step, flat, fresh] = v.gpus;
    eq([flat.state, flat.window, flat.period.rangePct, flat.period.hourly.p90Pct, flat.period.hourly.biggest], ["calm", "run", 0, 0, null]);
    eq([step.period.hours, step.period.low, step.period.high, step.period.rangePct, step.period.changePct], [29, 1, 1.21, 21, 21]);
    eq([step.period.hourly.biggest.pct, step.period.hourly.biggest.at], [10, new Date(METHOD_SINCE + 10 * H).toISOString()], "the first of two equal moves; the hole at hour 12 makes no move");
    eq([step.day.hours, step.day.rangePct, step.day.changePct, step.state, step.window], [23, 21, 21, "jumpy", "24h"]);
    eq([fresh.day, fresh.period, fresh.state, fresh.window], [null, null, null, null], "three hours of history: nothing claimed");
    eq(v.summary, { gpus: 3, calm: 1, moving: 0, jumpy: 1 });
  }],
  ["status history: every 5-minute slot is a run or a missed run", () => {
    const D = 86_400_000, S = 300_000, day0 = Date.UTC(2026, 11, 5);
    const prov = (ok) => JSON.stringify([{ id: "a", name: "A", ok: true }, { id: "b", name: "B", ok }]);
    // Launch at 23:00 on day 0, then every slot until 01:00 of day 1 except 00:10 and 00:15; the run in progress is not expected yet.
    const runs = [];
    for (let t = day0 + 23 * 3_600_000; t < day0 + D + 3_600_000; t += S) if (t !== day0 + D + 2 * S && t !== day0 + D + 3 * S) runs.push({ ts: t + 12_000, providers: prov(t < day0 + D) });
    const now = day0 + D + 3_600_000 + 30_000; // 01:00:30, the 01:00 run has not landed
    const h = buildHistory(runs, [{ at: day0 + D + 60_000 }, { at: day0 + D + 46 * 60_000 }, { at: day0 - D }], now, 30);
    eq([h.firstRun, h.since], ["2026-12-05T23:00:00.000Z", "2026-12-05T23:00:00.000Z"], "history starts at the first run, not 30 days back");
    eq([h.expected, h.runs, h.missed, h.uptime], [24, 22, 2, 91.67]);
    eq(h.days.map((d) => [d.date, d.runs, d.expected, d.missed, d.partial, d.pushes]), [["2026-12-05", 12, 12, 0, true, 0], ["2026-12-06", 10, 12, 2, true, 2]]);
    eq(h.gaps, [{ from: "2026-12-06T00:10:00.000Z", to: "2026-12-06T00:20:00.000Z", runs: 2 }], "two missed runs in a row are one gap");
    eq(h.sources.map((s) => [s.id, s.ok, s.runs, s.uptime]), [["a", 22, 22, 100], ["b", 12, 22, 54.55]]);
    eq([h.oracle.pushes, h.oracle.longestGapMinutes], [2, 45], "pushes before the window are not counted");
    eq(h.incidents.length, 1, "the 6 Dec incident is inside the window");
    // 90 seconds after the slot opens a run that is still missing counts as missed, and the gap is still open.
    const late = buildHistory(runs, [], now + 61_000, 30);
    eq([late.missed, late.gaps[0]], [3, { from: "2026-12-06T01:00:00.000Z", to: "2026-12-06T01:05:00.000Z", runs: 1 }]);
    const none = buildHistory([], [], now, 7);
    eq([none.expected, none.uptime, none.days, none.since], [0, null, [], null], "no runs: nothing claimed");
  }],
  ["settlement: time is read as UTC and never in the future", () => {
    const now = Date.UTC(2026, 11, 6, 12);
    eq(settlementTime("2026-12-05T12:00Z", now), Date.UTC(2026, 11, 5, 12));
    eq(settlementTime("2026-12-05T12:00", now), Date.UTC(2026, 11, 5, 12), "no zone means UTC");
    eq(settlementTime("2026-12-05T15:00:00+03:00", now), Date.UTC(2026, 11, 5, 12));
    eq(settlementTime("2026-12-05", now), Date.UTC(2026, 11, 5));
    eq(settlementTime(String(Date.UTC(2026, 11, 5, 12)), now), Date.UTC(2026, 11, 5, 12));
    eq(settlementTime("2026-12-07", now), null, "the future has no settlement price");
    eq(settlementTime("noon", now), null);
    eq(settlementTime(null, now), null);
  }],
  ["settlement: mean over the window, each run tied to its hash and its anchor", () => {
    const t = Date.UTC(2026, 11, 5, 12), M = 300000;
    const points = [{ ts: t - 3 * M, idx: 2.8 }, { ts: t - 2 * M, idx: 2.9 }, { ts: t - M, idx: 3.0 }, { ts: t, idx: 3.1 }];
    const raws = points.map((p, i) => ({ ts: p.ts, hash: "h" + i }));
    const anchors = [
      { root: "r0", from_ts: t - 9 * M, to_ts: t - 4 * M, runs: 6, tx: "0xa" }, // overlaps the query range but holds none of the runs
      { root: "r1", from_ts: t - 3 * M, to_ts: t - 2 * M, runs: 2, tx: "0xb" },
      { root: "r2", from_ts: t - M, to_ts: t - M, runs: 1, tx: "0xc" },
    ];
    const s = buildSettlement(points, raws, anchors, { gpu: "H100_SXM", at: t, window: "1h" });
    eq(s.price, 2.95);
    eq([s.low, s.high, s.runs, s.expected, s.complete], [2.8, 3.1, 4, 12, false]);
    eq(s.proof.anchors.map((a) => a.root), ["r1", "r2"], "only anchors that hold a run are cited");
    eq(s.proof.runs.map((r) => r[3]), [0, 0, 1, null]);
    eq(s.proof.runs[0], [t - 3 * M, 2.8, "h0", 0]);
    eq([s.proof.status, s.proof.anchoredRuns, s.proof.pendingRuns], ["pending", 3, 1], "the newest run waits for the next push");

    const one = buildSettlement(points, raws, anchors.concat({ root: "r3", from_ts: t, to_ts: t, runs: 1, tx: "0xd" }), { gpu: "H100_SXM", at: t, window: "run" });
    eq([one.price, one.runs, one.expected, one.complete, one.proof.status], [3.1, 1, 1, true, "anchored"]);
    eq(one.proof.anchors.map((a) => a.tx), ["0xd"]);
    eq(buildSettlement(points, [], [], { gpu: "H100_SXM", at: t, window: "1h" }).proof.status, "none", "runs from before the proof have no hash");
    eq(buildSettlement(points, raws, anchors.slice(2), { gpu: "H100_SXM", at: t - M, window: "1h" }).proof.status, "partly");
    eq(buildSettlement([], [], [], { gpu: "H100_SXM", at: t, window: "run" }), null);
    // method v4: the answer says how much of it rests on a held price
    eq(s.held, { runs: 0, share: 0, providers: [] });
    const h = buildSettlement(points.map((p, i) => ({ ...p, held: i === 1 ? '{"lium":1}' : i === 2 ? '{"lium":1,"akash":2}' : i === 3 ? "{}" : null })), raws, anchors, { gpu: "H100_SXM", at: t, window: "1h" });
    eq(h.held, { runs: 2, share: 50, providers: ["akash", "lium"] }, "an empty or missing held is not a held price");
    eq(h.price, 2.95, "the price itself is the same");
  }],
  ["GET /v1/settlement rejects an unknown GPU, a bad time and a bad window", async () => {
    const get = (q) => handle(new Request("https://flopx.xyz/v1/settlement?" + q), { DB: x402Db() }, fetch);
    eq((await get("gpu=NOPE&at=2026-12-05")).status, 400);
    eq((await get("gpu=H100_SXM&at=2999-01-01")).status, 400);
    eq((await get("gpu=H100_SXM&at=2026-12-05&window=7d")).status, 400);
  }],
  ["supply: GPUs listed and free at each provider survive smoothing", () => {
    const rows = computeIndex([
      { provider: "a", gpu: "H200", price: 4, count: 10, available: 6 }, { provider: "a", gpu: "H200", price: 4.2, count: 2, available: 2 },
      { provider: "b", gpu: "H200", price: 5, count: 3 },
    ]);
    const [r] = smooth(rows, [], Date.now());
    eq(r.supply.a.listed, 12); eq(r.supply.a.free, 8);
    eq(r.supply.b.listed, 3); eq(r.supply.b.free, null); // b does not report availability
    eq(r.offers, 15); eq(r.available, 8);
  }],
  ["nosana: an RTX 3060 counts only when the market says 12 GB", () => {
    const m = (name, type, vram) => ({ name, type, usd_reward_per_hour: 0.05, network_fee_percentage: 10, metadata: vram ? [{ key: "vram", value: vram }] : [] });
    eq(nosana.parse([m("NVIDIA 3060", "PREMIUM", "8GB"), m("NVIDIA 3060 Community", "COMMUNITY")]).length, 0);
    eq(nosana.parse([m("NVIDIA 3060", "PREMIUM", "12GB"), m("NVIDIA 4070 Community", "COMMUNITY")]).map((o) => o.gpu).join(), "RTX3060,RTX4070");
  }],
  ["mid-range cards: in the index, never in an oracle push, at most two in a fit", () => {
    const mk = (gpu, index) => ({ gpu, index, min: index, max: index, providers: 2, available: 9 });
    const ids = toPrices([mk("H100_SXM", 2.5), mk("RTX3060", 0.08), mk("RTX4070", 0.1), mk("RTX5070", 0.15), mk("RTX5080", 0.2), mk("IDX_COMPUTE", 98)], Date.now()).map((x) => x.gpu);
    eq(ids.join(), "H100_SXM,IDX_COMPUTE");
    const rows = [{ gpu: "RTX3060", label: "RTX 3060", vram: 12, index: 0.05, available: 9 }, { gpu: "RTX3090", label: "RTX 3090", vram: 24, index: 0.17, available: 9 }];
    eq(fit(rows, 20).find((s) => s.gpu === "RTX3060").count, 2);
    eq(fit(rows, 40).map((s) => s.gpu).join(), "RTX3090", "four small cards are not a setup");
  }],
  ["siro fit: one marketplace must fill the setup, held prices are not recommended", () => {
    const now = METHOD_SINCE + 20 * 3_600_000, data = { updatedAt: "x", providers: [{ id: "a", name: "A" }, { id: "b", name: "B" }, { id: "c", name: "C" }], gpus: [
      { gpu: "H100_SXM", label: "H100 SXM", vram: 80, index: 2, available: 4, byProvider: { a: 1, b: 2, c: 0.5 }, supply: { a: { free: 1 }, b: { free: 3 }, c: { free: 9 } }, held: [{ provider: "c", since: "s" }] },
      { gpu: "A40", label: "A40", vram: 48, index: 0.4, available: 3, byProvider: { a: 0.4 }, supply: { a: { free: 3 } }, held: [] }] };
    const rows = Array.from({ length: 10 }, (_, i) => ({ gpu: "H100_SXM", t: METHOD_SINCE + i * 3_600_000, v: i < 4 ? 1.5 : 3 }));
    rows.push({ gpu: "H100_SXM", t: METHOD_SINCE - 3_600_000, v: 0.01 }); // an older method: not counted
    const r = detailedFit({ gb: 140 }, data, rows, now), [h, a] = r.options[0].setups;
    eq(h.gpu, "H100_SXM"); eq(h.count, 2); eq(h.cheapest.id, "b"); eq(h.cheapest.perHour, 4);
    eq(h.marketplaces[0].id, "c"); eq(h.marketplaces[0].priceFrom, "s"); eq(h.marketplaces[1].enoughFree, false);
    eq(h.range.low, 1.5); eq(h.range.hours, 10); eq(h.range.cheaperHoursPct, 40);
    eq(a.gpu, "A40"); eq(a.count, 4); eq(a.cheapest, null); eq(a.range, null); // 3 free, 4 needed
    eq(r.cheapestNow.marketplace, "B");
    const none = detailedFit({ gb: 1e6 }, data, rows, now); eq(none.options[0].setups, []); eq(none.cheapestNow, null);
    eq(detailedFit(SAMPLE, data, rows, now).options.length, 4);
  }],
  ["siro fit: the route opens only to the secret, the test call gets the fixed sample", async () => {
    const env = { DB: stubDb(), SIRO_SECRET: "s3" };
    const post = (headers, body = '{"model":"mistral-7b"}', e = env) => handle(new Request("https://x.test/v1/siro/fit", { method: "POST", headers, body }), e);
    eq((await post({})).status, 401); eq((await post({ "x-siro-secret": "no" })).status, 401);
    eq((await post({ "x-siro-secret": "" }, undefined, { DB: stubDb() })).status, 401, "no secret set: closed");
    eq((await post({ "x-siro-secret": "undefined" }, undefined, { DB: stubDb() })).status, 401);
    eq((await post({ "x-siro-secret": "s3" })).status, 503, "open, empty db");
    for (const stored of ["s3\n", " s3 ", "s3\r\n"]) eq((await post({ "x-siro-secret": "s3" }, undefined, { DB: stubDb(), SIRO_SECRET: stored })).status, 503, "a pasted space or line break does not lock the gateway out");
    eq((await post({ "x-siro-secret": "s3" }, undefined, { DB: stubDb(), SIRO_SECRET: " \n" })).status, 401, "a blank secret stays closed");
    for (const b of ["", "[]", "{}", '{"model":"nope"}', '{"model":"constructor"}', '{"gb":-1}', '{"model":"mistral-7b","ctx":1}', '{"model":"mistral-7b","batch":1.5}']) eq((await post({ "x-siro-secret": "s3" }, b)).status, 400, b);
    eq((await handle(new Request("https://x.test/v1/siro/fit"), env)).status, 405);
    const req = (h) => new Request("https://x.test/", { method: "POST", headers: h, body: '{"model":"mistral-7b"}' });
    const idx = async () => ({ updatedAt: "x", providers: [], gpus: [] });
    const s = await siroAnswer(req({ "x-siro-test": "1" }), stubDb(), idx, false); eq(s.status, 200); eq(s.body.sample, true); eq(s.body.input.model, "llama-3.1-70b");
    const full = await siroAnswer(req({}), stubDb(), idx, true); eq(full.body.sample, undefined); eq(full.body.input.model, "mistral-7b");
  }],
  ["rent or buy: break-even hours, no break-even, and inputs that make no sense", () => {
    const { own, span, WATTS } = globalThis.FlopxOwn, i = { card: 7000, resale: 0, rent: 0.6, watts: 575, kwh: 0.16, hours: 4 };
    const r = own(i); eq(Math.round(r.power * 1000), 92); eq(Math.round(r.evenHours), 13780); eq(Math.round(r.evenDays), 3445); eq(r.rentYear, 876);
    eq(Math.round(own({ ...i, resale: 3500 }).evenHours), 6890, "half the money back, half the hours"); eq(own({ ...i, resale: 7000 }).evenHours, 0);
    eq(own({ ...i, rent: 0.05 }).evenHours, null, "power alone costs more than the rent"); eq(own({ ...i, hours: 24 }).evenHours, r.evenHours, "hours a day change the days, not the hours");
    for (const bad of [{ card: 0 }, { card: NaN }, { hours: 0 }, { hours: 25 }, { kwh: -1 }, { rent: 0 }, { watts: 0 }, { resale: -1 }]) eq(own({ ...i, ...bad }), null, JSON.stringify(bad));
    eq([0.2, 1, 45, 400, 730.5, 3445].map(span), ["less than a day", "1 day", "45 days", "13 months", "2 years", "9.4 years"]);
    for (const id of Object.keys(WATTS)) eq(GPUS.some((g) => g.id === id), true, id);
  }],
  ["power next to rent: cost, share, order and inputs that make no sense", () => {
    const { power, rank, cents, pct, WATTS, PRICES } = globalThis.FlopxPower, i = { watts: 700, kwh: 0.14, rent: 2.56 };
    const r = power(i); eq(cents(r.hour), "9.8¢"); eq(pct(r.share), "3.8%"); eq(r.evenKwh.toFixed(2), "3.66"); eq(Math.round(r.month), 72);
    eq(cents(power({ ...i, extra: 50 }).hour), "14.7¢"); eq(power({ ...i, kwh: 0 }).hour, 0, "free power is allowed"); eq(cents(0.79), "79.0¢"); eq(cents(2.56), "$2.56"); eq(cents(0.996), "$1.00");
    const l = rank([{ gpu: "H100_SXM", index: 2.56 }, { gpu: "B300", index: 14.5 }, { gpu: "RTX3060", index: 0.075 }, { gpu: "H200", index: null }], 0.14, 0);
    eq(l.map((x) => x.g.gpu).join(), "RTX3060,H100_SXM", "no wattage or no price is left out"); eq(WATTS.B300, undefined, "no figure is made up"); eq(PRICES.length, 3);
    for (const bad of [{ watts: 0 }, { watts: undefined }, { kwh: -1 }, { kwh: NaN }, { kwh: 11 }, { rent: 0 }, { rent: null }, { extra: -5 }, { extra: 301 }]) eq(power({ ...i, ...bad }), null, JSON.stringify(bad));
  }],
  ["training run: cost, what the free GPUs cover, and inputs that make no sense", () => {
    const { train, money, count, span, RUNS } = globalThis.FlopxTrain, i = { gpus: 220000, days: 20, price: 14.17, available: 100 };
    const r = train(i); eq(r.hours, 105600000); eq(money(r.cost), "$1.5 billion"); eq(Math.round(r.freeDays), 44000); eq(span(r.freeDays), "120 years"); eq(r.share, 100 / 220000);
    eq(train({ ...i, available: null }).share, null, "unknown is not zero"); eq(train({ ...i, available: 0 }).share, 0); eq(train({ ...i, available: 0 }).freeDays, null);
    const small = train({ gpus: 8, days: 7, price: 2.56, available: 61 }); eq(money(small.cost), "$3,441"); eq(small.share, 1); eq(small.freeDays, null, "enough are free");
    for (const bad of [{ gpus: 0 }, { gpus: 1.5 }, { gpus: NaN }, { gpus: 2e7 }, { days: 0 }, { days: 4000 }, { price: 0 }, { price: null }]) eq(train({ ...i, ...bad }), null, JSON.stringify(bad));
    eq([18.6, 3441, 999499, 999500, 78950000, 999.6e6, 1.565e9].map(money), ["$18.60", "$3,441", "$999,499", "$1 million", "$79 million", "$1 billion", "$1.56 billion"]);
    eq([1, 2.5, 45, 400, 44000].map(span), ["1 day", "2.5 days", "45 days", "13 months", "120 years"]); eq([48, 1344, 105600000].map(count), ["48", "1,344", "105.6 million"]);
    for (const p of RUNS) eq(GPUS.some((g) => g.id === p.gpu), true, p.id);
    const llama = RUNS.find((p) => p.id === "llama"); eq((llama.gpus * llama.days * 24 / 1e6).toFixed(2), "30.84", "the GPU-hours Meta states");
  }],
  ["daily Telegram post: honest moves, once a day, no double posts, silent without keys", async () => {
    const now = Date.parse("2026-12-25T08:04:00Z"), g = (gpu, index, change24h, more = {}) => ({ gpu, label: gpu, index, change24h, sourcesChanged24h: false, offers: 50, providers: 3, available: 10, ...more });
    const idx = { updatedAt: "2026-12-25T08:00:12Z", gpus: [g("B300", 14.381, -2.54), g("H100_SXM", 2.65, 0.2), g("RTX5090", 0.6, 9, { sourcesChanged24h: true }), g("L4", 1, 40, { offers: 3 })] };
    const t = dailyText(idx);
    ok(t.startsWith("GPU prices, 25 December\n") && t.includes("B300: $14.38, down 2.5%") && t.includes("H100_SXM: $2.65, no change"), t);
    ok(/RTX5090: \$0\.60\n/.test(t) && !t.includes("L4") && t.includes("No big moves") && t.includes("30 GPUs"), "a new marketplace is not a price move, and three listings are not a market");
    ok(dailyText({ ...idx, gpus: [...idx.gpus, g("A40", 1.2, -16.8)] }).includes("Biggest move: A40, down 16.8% to $1.20")); eq(dailyText({ ...idx, gpus: idx.gpus.slice(0, 2) }), null);
    let kv = null, sent = []; const DB = { prepare: (q) => ({ first: async () => kv && { v: kv }, bind: (v) => ({ run: async () => { kv = v; } }) }) }, env = { DB, TG_BOT_TOKEN: "1:x", TG_CHANNEL: "@c" };
    const say = (status) => async (u, o) => { sent.push([u, JSON.parse(o.body)]); return { ok: status === 200, status }; };
    eq(await dailyPost({ DB }, idx, say(200), now), "off"); eq(await dailyPost(env, idx, say(200), now - 5 * 60_000), "not time"); eq(await dailyPost(env, idx, say(200), now + 3600_000), "old prices"); eq(sent.length, 0);
    eq(await dailyPost(env, idx, say(403), now), "refused 403"); eq(await dailyPost(env, idx, say(200), now), "sent"); eq(await dailyPost(env, idx, say(200), now), "done"); eq(sent.length, 2); eq(sent[1][1].chat_id, "@c");
    kv = null; eq(await dailyPost(env, idx, async () => { throw new Error("lost"); }, now), "no answer"); eq(await dailyPost(env, idx, say(200), now), "done", "a lost answer is not sent twice");
    kv = null; for (let i = 0; i < 3; i++) await dailyPost(env, idx, say(400), now); eq(await dailyPost(env, idx, say(200), now), "done", "three refusals, then quiet until tomorrow");
    const next = Date.parse("2026-12-26T08:04:00Z"); eq(await dailyPost(env, { ...idx, updatedAt: "2026-12-26T08:00:00Z" }, say(200), next), "sent", "a new day posts again");
  }],
  ["rent links: every marketplace has a page, only for GPUs we know", async () => {
    await import("../web/rent-links.js"); const { rentUrl, PAGES } = globalThis.FlopxRent, { ADAPTERS } = await import("../src/collect.js"), { GPUS: all } = await import("../src/gpus.js"), ids = new Set(all.map((g) => g.id));
    for (const a of ADAPTERS) ok(rentUrl(a.id, "H100_SXM")?.startsWith("https://"), a.id);
    for (const [m, p] of Object.entries(PAGES)) for (const g of Object.keys(p[3])) ok(ids.has(g), `${m} ${g}`);
    eq([rentUrl("lium", "RTX4090"), rentUrl("akash", "RTX4090"), rentUrl("spheron", "A100_40G")], ["https://lium.io/gpu/rtx-4090", "https://akash.network/pricing/gpus/", "https://www.spheron.network/gpu-rental/"], "no page for the model: the general page, not a similar GPU");
    eq([rentUrl("unknown", "RTX4090"), rentUrl("constructor", "RTX4090"), rentUrl("lium", "constructor")], [null, null, "https://lium.io/gpu-rental"]);
  }],
);
