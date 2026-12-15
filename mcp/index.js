#!/usr/bin/env node
// FLOPX MCP server: GPU-hour prices for AI agents. Zero dependencies, stdio transport (newline-delimited JSON-RPC).
// Also list prices of cloud quantum computers (quantum_prices, quantum_cost).
// Data: the public FLOPX API (https://flopx.xyz), no key needed. Set FLOPX_API to point elsewhere,
// FLOPX_API_KEY to send an API key (https://flopx.xyz/account) for a higher rate limit.
import { createInterface } from "node:readline";

const API = (process.env.FLOPX_API || "https://flopx.xyz").replace(/\/+$/, "");
const VERSION = "0.2.0";
const KEY = process.env.FLOPX_API_KEY || "";

async function api(path) {
  const r = await fetch(API + path, { headers: { "user-agent": "flopx-mcp/" + VERSION, ...(KEY ? { "x-api-key": KEY } : {}) } });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body.error || `HTTP ${r.status}`);
  return body;
}

const usd = (x) => (x == null ? "n/a" : "$" + Number(x).toFixed(2));
const norm = (s) => String(s).toUpperCase().replace(/[^A-Z0-9]/g, "");
/** Match "H100 SXM", "h100_sxm", "rtx 4090" ... against index rows. */
export function findGpu(gpus, q) {
  const k = norm(q);
  return gpus.find((g) => norm(g.gpu) === k) || gpus.find((g) => norm(g.label) === k) || gpus.find((g) => norm(g.gpu).startsWith(k) || norm(g.label).startsWith(k));
}

/** Tasks a run has to be sent as: the cloud limits the shots in one task (maxShots), and each extra task pays its fee. */
const tasksFor = (s, shots) => (s.maxShots > 0 ? Math.max(1, Math.ceil(shots / s.maxShots)) : 1);
/** Cost of one experiment on every system billed per task and per shot, cheapest first. */
export function quantumCost(systems, tasks, shots, gated = false) {
  return systems.filter((s) => s.perTask > 0 && s.perShot > 0 && !(gated && s.analog)) // an analog machine cannot run a circuit made of gates
    .map((s) => ({ system: s.system, via: s.via, ...(s.analog ? { analog: true } : {}), perTask: s.perTask, perShot: s.perShot, ...(tasksFor(s, shots) > 1 ? { sentAs: tasks * tasksFor(s, shots), maxShots: s.maxShots } : {}), cost: Math.round((tasks * tasksFor(s, shots) * s.perTask + tasks * shots * s.perShot) * 100) / 100 }))
    .sort((a, b) => a.cost - b.cost);
}
/** Cost on systems billed per gate (IonQ on Azure): every gate once per shot, with a minimum per program. One task = one program. */
export function quantumGateCost(systems, tasks, shots, gates1q, gates2q) {
  return systems.filter((s) => s.per1qGateShot > 0 && s.per2qGateShot > 0 && s.perProgramMin > 0 && !s.retired) // a retired machine keeps its list price but is in no bill
    .map((s) => {
      const raw = shots * (gates1q * s.per1qGateShot + gates2q * s.per2qGateShot), atMinimum = raw < s.perProgramMin;
      return { system: s.system, via: s.via, per1qGateShot: s.per1qGateShot, per2qGateShot: s.per2qGateShot, perProgramMin: s.perProgramMin, atMinimum, cost: Math.round(tasks * (atMinimum ? s.perProgramMin : raw) * 100) / 100 };
    })
    .sort((a, b) => a.cost - b.cost);
}
/** One /v1/check answer as plain sentences. */
export function checkText(d) {
  const p = usd(d.price);
  if (d.verdict === "no-offers") return `No ${d.label} is listed right now, so there is nothing to compare ${p} with. FLOPX index: ${usd(d.index)}/h.`;
  const lines = [`${d.label} at ${p}/h: ${d.cheaperThanPct}% of the ${d.units} GPUs listed on ${d.marketplaces} marketplace(s) ask more, ${d.dearerThanPct}% ask less. Cheapest ${usd(d.cheapest)}, dearest ${usd(d.dearest)}, FLOPX index ${usd(d.index)} (${d.vsIndexPct > 0 ? "+" : ""}${d.vsIndexPct}% against it).`];
  if (d.thin) lines.push("Few GPUs are listed, so the shares say little.");
  const f = d.fill;
  if (f && f.filled) lines.push(`${f.enough ? `The cheapest ${f.filled}` : `Only ${f.filled} of ${f.count} are listed; they`} average ${usd(f.avgPrice)}/h (${usd(f.perHour)}/h for the set, the last one asks ${usd(f.topPrice)}). The quote is ${Math.abs(f.vsQuotePct)}% ${f.vsQuotePct >= 0 ? "above" : "below"} that average. A listed GPU may already be rented.`);
  else if (f) lines.push(`None are listed to fill ${f.count}.`);
  lines.push(`Page: https://flopx.xyz/check?gpu=${d.gpu}&price=${d.price}${f && f.count > 1 ? `&count=${f.count}` : ""}`);
  return lines.join("\n");
}
/** One /v1/quantum/clouds answer as plain sentences. */
/** Plain sentences for /v1/quantum/need. */
export function needText(d) {
  const n = (v) => Number(v).toLocaleString("en-US");
  const lines = d.rows.map((r) => r.shots == null ? `${r.system} (${r.via}): too few shots survive this circuit to price it.`
    : `${r.system} (${r.via}): buy ${n(r.shots)} shots, ${money(r.cost)}${r.tasks > 1 ? ` sent as ${r.tasks} tasks` : " for one task"}; ${(r.cleanShare * 100).toFixed(1)}% of shots have no gate error.`);
  return `For ${n(d.cleanShots)} shot(s) with no gate error through ${d.gates1q} one-qubit and ${d.gates2q} two-qubit gates, smallest bill first:\n` + lines.join("\n")
    + `\nAn estimate and an average, from stated gate fidelities (checked ${d.fidelityChecked}). AWS limits the shots in one task, so a larger run is priced as several tasks; limits on Azure are not applied. Readout, idle errors and routing overhead are not counted, so real machines need more.\nPage: https://flopx.xyz/quantum`;
}

export function cloudsText(d) {
  const m = (x) => "$" + Number(x).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (!d.machines?.length) return "No machine is listed in more than one cloud right now.";
  const lines = d.machines.map((r) => {
    const [a, b] = r.clouds;
    if (r.kind === "gates") return `${r.system}: ${a.via} ${m(a.cost)}, ${b.via} ${m(b.cost)}` + (r.cheaper ? `. ${r.cheaper} is cheaper, ${r.ratio}x.` : ". The same bill.")
      + ` Below ${r.minShots} shots per task ${a.via} is cheaper for any circuit.` + (r.maxGates2q != null ? ` At this size ${b.via} is cheaper up to ${r.maxGates2q} two-qubit gates.` : "");
    return `${r.system}: ${a.via} ${m(a.cost)}. ${b.via} bills ${m(b.perSecond)} per second the job runs, so it is cheaper only if the job finishes in under ${r.breakEvenSeconds} s (${r.breakEvenMsPerShot} ms a shot). No price list says how long a job runs.`;
  });
  return `One task of ${d.shots} shot(s), ${d.gates1q} one-qubit and ${d.gates2q} two-qubit gates${d.mitigation ? ", error mitigation on in the per-gate cloud (its default)" : ", error mitigation switched off in the per-gate cloud"}, list prices:\n` + lines.join("\n")
    + "\nSame machine does not mean same service: queues, limits and access differ between clouds.\nPage: https://flopx.xyz/quantum";
}
const count = (x) => { const v = Math.round(Number(x)); return Number.isFinite(v) && v >= 0 ? Math.min(v, 1e9) : null; };
const whole = (x, d) => { const v = Math.round(Number(x)); return Number.isFinite(v) && v > 0 ? Math.min(v, 1e9) : d; };
const money = (x) => "$" + Number(x).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const TOOLS = [
  {
    name: "gpu_prices",
    description: "Current FLOPX index: fair USD price per GPU-hour for every tracked GPU (B300, B200, H200, H100, A100, L40S, RTX 4090 ...), with min/max across providers, 24h change and how many are rentable now.",
    inputSchema: { type: "object", properties: {} },
    async run() {
      const d = await api("/v1/index");
      const lines = d.gpus.map((g) => `${g.label.padEnd(14)} ${usd(g.index).padStart(7)}/h  range ${usd(g.min)}-${usd(g.max)}  24h ${g.change24h == null ? "n/a" : (g.change24h > 0 ? "+" : "") + g.change24h + "%"}  available ${g.available ?? "n/a"}  providers ${g.providers}`);
      return { text: `FLOPX index, updated ${d.updatedAt}\n` + lines.join("\n"), data: d };
    },
  },
  {
    name: "gpu_price",
    description: "Fair price per hour for one GPU, its range, per-provider prices and live availability. Example gpu: \"H100 SXM\", \"A100 80GB\", \"RTX 4090\".",
    inputSchema: { type: "object", properties: { gpu: { type: "string", description: "GPU name or FLOPX id" } }, required: ["gpu"] },
    async run({ gpu }) {
      const d = await api("/v1/index");
      const g = findGpu(d.gpus, gpu);
      if (!g) return { text: `Unknown GPU "${gpu}". Tracked: ${d.gpus.map((x) => x.label).join(", ")}`, isError: true };
      const by = Object.entries(g.byProvider || {}).map(([p, v]) => `${p} ${usd(v)}`).join(", ");
      return { text: `${g.label} (${g.vram} GB): index ${usd(g.index)}/h, range ${usd(g.min)}-${usd(g.max)}, ${g.offers} offers from ${g.providers} provider(s) [${by}], ${g.available ?? "n/a"} rentable now. Updated ${d.updatedAt}.`, data: g };
    },
  },
  {
    name: "price_check",
    description: "Is a quoted GPU rental price cheap? Places a USD price per GPU-hour among the on-demand offers listed right now: the share of listed GPUs asking more and less, the cheapest and dearest, and the FLOPX index. Give count to price a whole set: the average of the cheapest N listed GPUs, taken in order of price. A listed GPU may already be rented, so that average is a floor.",
    inputSchema: {
      type: "object",
      properties: {
        gpu: { type: "string", description: "GPU name or FLOPX id, e.g. H100, RTX 4090" },
        price: { type: "number", description: "the quoted price, USD per GPU-hour" },
        count: { type: "number", description: "optional: how many GPUs are needed" },
      },
      required: ["gpu", "price"],
    },
    async run({ gpu, price, count: n }) {
      const p = Number(price), c = whole(n, 0);
      if (!(p > 0)) return { text: "price must be USD per GPU-hour, above 0", isError: true };
      const d = await api(`/v1/check?gpu=${encodeURIComponent(gpu)}&price=${p}${c > 0 ? `&count=${Math.min(c, 10000)}` : ""}`);
      if (d.error) return { text: d.error, isError: true };
      return { text: checkText(d), data: d };
    },
  },
  {
    name: "price_history",
    description: "Index history for one GPU, as [unix_ms, usd_per_hour] points.",
    inputSchema: { type: "object", properties: { gpu: { type: "string" }, range: { type: "string", enum: ["24h", "7d", "30d", "90d"], default: "7d" } }, required: ["gpu"] },
    async run({ gpu, range = "7d" }) {
      const idx = await api("/v1/index");
      const g = findGpu(idx.gpus, gpu);
      if (!g) return { text: `Unknown GPU "${gpu}".`, isError: true };
      const d = await api(`/v1/history/${g.gpu}?range=${encodeURIComponent(range)}`);
      const v = d.points.map((p) => p[1]);
      const sum = v.length ? `first ${usd(v[0])}, last ${usd(v[v.length - 1])}, low ${usd(Math.min(...v))}, high ${usd(Math.max(...v))}, ${v.length} points` : "no points";
      return { text: `${g.label} ${range}: ${sum}`, data: d };
    },
  },
  {
    name: "fit_model",
    description: "Cheapest GPU setups (1, 2, 4 or 8 identical GPUs) that can serve a model, priced at the live index, rentable setups first. Give a known model id, or a raw memory need in GB.",
    inputSchema: {
      type: "object",
      properties: {
        model: { type: "string", description: "e.g. llama-3.1-70b, qwen2.5-72b, deepseek-v3, mixtral-8x7b (list_models shows all)" },
        quant: { type: "string", enum: ["fp16", "fp8", "int8", "int4"], default: "fp16" },
        ctx: { type: "number", description: "context length in tokens", default: 8192 },
        batch: { type: "number", description: "concurrent sequences", default: 1 },
        gb: { type: "number", description: "raw memory need in GB, instead of model" },
      },
    },
    async run({ model, quant, ctx, batch, gb }) {
      const qs = new URLSearchParams();
      if (gb) qs.set("gb", gb);
      else { qs.set("model", model || ""); if (quant) qs.set("quant", quant); if (ctx) qs.set("ctx", ctx); if (batch) qs.set("batch", batch); }
      const d = await api("/v1/fit?" + qs);
      const head = d.model
        ? `${d.model} ${d.quant}, ctx ${d.ctx}, batch ${d.batch}: needs ~${d.needGb.total} GB (weights ${d.needGb.weights} + KV cache ${d.needGb.kv} + 10% overhead)`
        : `Need ${d.needGb.total} GB`;
      const rows = d.setups.map((s) => `${s.count}x ${s.label} (${s.vram} GB)  ${usd(s.perHour)}/h  ~$${s.perMonth}/mo  ${s.rentableNow === true ? "rentable now" : s.rentableNow === false ? "not enough free now" : "availability unknown"}`);
      return { text: head + "\n" + (rows.join("\n") || "No tracked setup of up to 8 GPUs fits."), data: d };
    },
  },
  {
    name: "quantum_prices",
    description: "List prices of cloud quantum computers (AWS Braket, IBM Quantum, Azure Quantum): fee per task and per shot, price of an hour, qubits and price per qubit-hour, plus every price change recorded so far. List prices, not a market.",
    inputSchema: { type: "object", properties: {} },
    async run() {
      const d = await api("/v1/quantum");
      const rows = d.systems.map((s) => {
        const parts = [];
        if (s.perTask) parts.push(`${money(s.perTask)}/task + $${s.perShot}/shot`);
        if (s.perHour) parts.push(`${money(s.perHour)}/hour (${s.hourKind})`);
        if (s.perHourEur) parts.push(`EUR ${s.perHourEur}/hour`);
        if (s.perMonth) parts.push(`${money(s.perMonth)}/month`);
        if (s.qubits) parts.push(`${s.qubits} qubits, ${money(s.perHourPerQubit)} per qubit-hour`);
        return `${s.system} via ${s.via}: ${parts.join(", ") || s.note}`;
      });
      const ch = d.changes?.items ?? [];
      const log = ch.length
        ? "Price changes recorded:\n" + ch.map((c) => `${c.at.slice(0, 10)} ${c.system} ${c.field}: ${c.from} -> ${c.to} (${c.changePct > 0 ? "+" : ""}${c.changePct}%)`).join("\n")
        : d.changes?.since ? `No AWS Braket price has moved since ${d.changes.since.slice(0, 10)}.` : "Price change record starts with the next read.";
      return { text: `Quantum list prices (AWS rows read ${d.updatedAt ?? "from the pricing page"}, other rows checked ${d.checked}). A QPU hour and a GPU hour do different work.\n` + rows.join("\n") + "\n" + log, data: d };
    },
  },
  {
    name: "quantum_cost",
    description: "Cost of a quantum experiment (tasks x shots per task) on every quantum computer billed per task and per shot (AWS Braket on demand), cheapest first. Give gates_1q and gates_2q (gates in one circuit) to also price IonQ on Azure Quantum, which charges every gate once per shot with a minimum per program. Optionally one system, e.g. \"IonQ Forte\". The machines differ in what they can run, so the cheapest is not always an option.",
    inputSchema: {
      type: "object",
      properties: {
        tasks: { type: "number", description: "number of tasks (circuits submitted)", default: 1 },
        shots: { type: "number", description: "shots per task", default: 1000 },
        system: { type: "string", description: "optional system name, e.g. IQM Garnet" },
        gates_1q: { type: "number", description: "optional: one-qubit gates in one circuit, for systems billed per gate" },
        gates_2q: { type: "number", description: "optional: two-qubit gates in one circuit, for systems billed per gate" },
        error_mitigation: { type: "boolean", description: "optional, default true: IonQ on Azure Quantum has error mitigation on by default, which sets a higher minimum per program; false prices it switched off" },
      },
    },
    async run({ tasks, shots, system, gates_1q, gates_2q, error_mitigation }) {
      const t = whole(tasks, 1), sh = whole(shots, 1000);
      const g1 = count(gates_1q), g2 = count(gates_2q), gated = g1 != null || g2 != null;
      const d = await api("/v1/quantum");
      let rows = quantumCost(d.systems, t, sh, gated);
      const emOn = error_mitigation !== false;
      const sys = emOn ? d.systems.map((s) => (s.perProgramMinEm > 0 ? { ...s, perProgramMin: s.perProgramMinEm } : s)) : d.systems;
      if (gated) rows = [...rows, ...quantumGateCost(sys, t, sh, g1 ?? 0, g2 ?? 0)].sort((a, b) => a.cost - b.cost);
      if (system) {
        const k = norm(system);
        const hit = rows.filter((r) => norm(r.system) === k || norm(r.system).includes(k));
        if (!hit.length) return { text: `Unknown system "${system}". Billed per task and shot: ${rows.map((r) => r.system).join(", ")}`, isError: true };
        rows = hit;
      }
      const lines = rows.map((r) => r.perProgramMin
        ? `${r.system} (${r.via}): ${money(r.cost)} = ` + (r.atMinimum ? `${t} x $${r.perProgramMin} minimum per program` : `${t} x ${sh} shots x (${g1 ?? 0} x $${r.per1qGateShot} + ${g2 ?? 0} x $${r.per2qGateShot})`)
        : `${r.system} (${r.via}): ${money(r.cost)} = ${r.sentAs ?? t} x $${r.perTask} + ${t * sh} x $${r.perShot}${r.sentAs ? ` (sent as ${r.sentAs} tasks: ${r.maxShots} shots is the most in one)` : ""}${r.analog ? " (an analog machine: analog programs only, not gate circuits)" : ""}`);
      const rc = rows.find((r) => r.perTask);
      return { text: `${t} task(s) of ${sh} shot(s)${gated ? `, ${g1 ?? 0} one-qubit and ${g2 ?? 0} two-qubit gates per circuit` : ""}, list prices:\n` + lines.join("\n")
        + (gated ? "\nPer-gate systems: one task is counted as one program, " + (emOn ? "with error mitigation on, the default on Azure Quantum (a higher minimum per program)." : "with error mitigation switched off.") : "")
        + (rc ? `\nReceipt: https://flopx.xyz/receipt?q=${encodeURIComponent(rc.system)}&tasks=${t}&shots=${sh}` : ""), data: rows };
    },
  },
  {
    name: "quantum_clean",
    description: "Estimated price of a shot with no gate error on each quantum computer: the bill for one task divided by the share of shots the maker's stated gate fidelities leave clean (f1^gates_1q * f2^gates_2q). Also the two-qubit depth at which half the shots are lost. An estimate, not a measurement: readout, idle errors and routing overhead are not counted.",
    inputSchema: {
      type: "object",
      properties: {
        shots: { type: "number", description: "shots in one task", default: 1000 },
        gates_1q: { type: "number", description: "one-qubit gates in one circuit", default: 0 },
        gates_2q: { type: "number", description: "two-qubit gates in one circuit", default: 0 },
      },
      required: ["gates_2q"],
    },
    async run({ shots, gates_1q, gates_2q }) {
      const sh = Math.min(whole(shots, 1000), 1e6), g1 = Math.min(count(gates_1q) ?? 0, 1e5), g2 = Math.min(count(gates_2q) ?? 0, 1e5);
      const d = await api(`/v1/quantum/clean?shots=${sh}&gates_1q=${g1}&gates_2q=${g2}`);
      const lines = d.rows.map((r) => `${r.system} (${r.via}): ${(r.cleanShare * 100).toFixed(1)}% of shots with no gate error, $${r.perCleanShot} per clean shot ($${r.perShot} per shot, ${money(r.cost)} for the task); half the shots are lost at ${r.halfDepth2q} two-qubit gates.`);
      return { text: `One task of ${sh} shot(s), ${g1} one-qubit and ${g2} two-qubit gates, cheapest clean shot first:\n` + lines.join("\n") + `\nEstimate from stated gate fidelities (checked ${d.fidelityChecked}); readout, idle errors and routing overhead are not counted, so real numbers are lower.\nPage: https://flopx.xyz/quantum`, data: d.rows };
    },
  },
  {
    name: "quantum_need",
    description: "How many shots to buy on each quantum computer so that, on average, a wanted number of them have no gate error, and the bill for one task of that size. The clean-shot estimate turned around: shots = clean_shots / (f1^gates_1q * f2^gates_2q) from the maker's stated gate fidelities. An estimate, not a measurement: readout, idle errors and routing overhead are not counted, so real machines need more.",
    inputSchema: {
      type: "object",
      properties: {
        clean_shots: { type: "number", description: "shots with no gate error wanted", default: 1000 },
        gates_1q: { type: "number", description: "one-qubit gates in one circuit", default: 0 },
        gates_2q: { type: "number", description: "two-qubit gates in one circuit", default: 0 },
        error_mitigation: { type: "boolean", description: "price IonQ on Azure Quantum with error mitigation on, as it is by default there", default: true },
      },
      required: ["gates_2q"],
    },
    async run({ clean_shots, gates_1q, gates_2q, error_mitigation }) {
      const c = Math.min(whole(clean_shots, 1000), 1e6), g1 = Math.min(count(gates_1q) ?? 0, 1e5), g2 = Math.min(count(gates_2q) ?? 0, 1e5);
      const d = await api(`/v1/quantum/need?clean_shots=${c}&gates_1q=${g1}&gates_2q=${g2}${error_mitigation === false ? "&mitigation=0" : ""}`);
      return { text: needText(d), data: d.rows };
    },
  },
  {
    name: "quantum_clouds",
    description: "Quantum computers sold in more than one cloud (IonQ Forte and Rigetti Cepheus on AWS Braket and Azure Quantum): the bill for one task in each cloud and where the cheaper one flips. Give shots per task and, for clouds billed per gate, gates_1q and gates_2q of one circuit. List prices.",
    inputSchema: {
      type: "object",
      properties: {
        shots: { type: "number", description: "shots in one task", default: 1000 },
        gates_1q: { type: "number", description: "one-qubit gates in one circuit", default: 0 },
        gates_2q: { type: "number", description: "two-qubit gates in one circuit", default: 0 },
        error_mitigation: { type: "boolean", description: "IonQ on Azure Quantum has error mitigation on by default, which sets a higher minimum per program; false prices it switched off", default: true },
      },
    },
    async run({ shots, gates_1q, gates_2q, error_mitigation }) {
      const sh = Math.min(whole(shots, 1000), 1e6), g1 = Math.min(count(gates_1q) ?? 0, 1e6), g2 = Math.min(count(gates_2q) ?? 0, 1e6);
      const d = await api(`/v1/quantum/clouds?shots=${sh}&gates_1q=${g1}&gates_2q=${g2}${error_mitigation === false ? "&mitigation=0" : ""}`);
      return { text: cloudsText(d), data: d.machines };
    },
  },
  {
    name: "list_models",
    description: "Models that fit_model knows by id.",
    inputSchema: { type: "object", properties: {} },
    async run() {
      const d = await api("/v1/models");
      return { text: d.models.map((m) => `${m.id}  ${m.label}  ${m.params}B`).join("\n"), data: d };
    },
  },
];

const send = (m) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...m }) + "\n");
const reply = (id, result) => send({ id, result });
const fail = (id, code, message) => send({ id, error: { code, message } });

async function onMessage({ id, method, params }) {
  if (id === undefined) return; // notifications (initialized, cancelled) need no answer
  switch (method) {
    case "initialize":
      return reply(id, {
        protocolVersion: params?.protocolVersion || "2025-06-18",
        capabilities: { tools: {} },
        serverInfo: { name: "flopx", version: VERSION },
        instructions: "FLOPX is an open GPU-hour price index. Use gpu_prices / gpu_price for fair rental prices and fit_model to size and price a deployment. price_check tells whether a quoted price is cheap among the offers listed now, for one GPU or a set. quantum_prices / quantum_cost give list prices of cloud quantum computers and the cost of an experiment; quantum_clouds compares the clouds that sell the same machine.",
      });
    case "ping":
      return reply(id, {});
    case "tools/list":
      return reply(id, { tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
    case "tools/call": {
      const tool = TOOLS.find((t) => t.name === params?.name);
      if (!tool) return fail(id, -32602, "unknown tool " + params?.name);
      try {
        const r = await tool.run(params.arguments || {});
        return reply(id, { content: [{ type: "text", text: r.text }], isError: !!r.isError });
      } catch (e) {
        return reply(id, { content: [{ type: "text", text: "FLOPX API error: " + e.message }], isError: true });
      }
    }
    default:
      return fail(id, -32601, "method not found: " + method);
  }
}

createInterface({ input: process.stdin }).on("line", (line) => {
  if (!line.trim()) return;
  let msg;
  try { msg = JSON.parse(line); } catch { return fail(null, -32700, "parse error"); }
  onMessage(msg).catch((e) => fail(msg.id ?? null, -32603, e.message));
});
