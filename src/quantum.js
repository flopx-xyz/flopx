// Quantum compute prices: public list prices of cloud quantum computers (QPUs).
// Unlike GPUs this is not a spot market: providers publish fixed price lists that change rarely.
// AWS Braket is refreshed from the official AWS Price List API; IBM and Azure are list prices
// checked by hand on the provider page (see `checked` and `source` on every row).

export const CHECKED = "2026-12-08";
export const REFRESH_MS = 12 * 3_600_000;
const AWS_PRICE = "https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonBraket/current";
export const AWS_REGIONS = ["us-east-1", "us-west-1", "eu-north-1"];
const AWS_SOURCE = "https://aws.amazon.com/braket/pricing/";

/**
 * QPUs currently listed on the AWS Braket pricing page. device = `devicename` in the AWS price list.
 * qubits = physical qubits as stated on qubitsSource (checked 2026-12-08).
 * maxShots, minShots = the most and the fewest shots AWS takes in one on-demand task (LIMITS_SOURCE, checked LIMITS_CHECKED);
 * a missing one means the page states none.
 * analog = the machine runs analog programs (AWS lists it under Analog Hamiltonian Simulation), not gate circuits (checked 2026-12-12).
 */
export const LIMITS_SOURCE = "https://docs.aws.amazon.com/braket/latest/developerguide/braket-quotas.html";
export const LIMITS_CHECKED = "2026-12-15";
export const AWS_DEVICES = [
  { provider: "AQT", device: "IBEX-Q1", system: "AQT IBEX-Q1", maxShots: 2000, qubits: 12, qubitsSource: "https://www.aqt.eu/products/ibex-q1/" },
  { provider: "IonQ", device: "Forte-1", system: "IonQ Forte", minShots: 100, qubits: 36, qubitsSource: "https://ionq.com/quantum-systems/forte" },
  { provider: "IQM", device: "Emerald", system: "IQM Emerald", maxShots: 20_000, qubits: 54, qubitsSource: "https://docs.aws.amazon.com/braket/latest/developerguide/braket-submit-tasks.html" },
  { provider: "IQM", device: "Garnet", system: "IQM Garnet", maxShots: 20_000, qubits: 20, qubitsSource: "https://docs.aws.amazon.com/braket/latest/developerguide/braket-submit-tasks.html" },
  { provider: "QuEra", device: "Aquila", system: "QuEra Aquila", maxShots: 1000, qubits: 256, qubitsSource: "https://aws.amazon.com/braket/quantum-computers/quera/", analog: true, analogSource: "https://docs.aws.amazon.com/braket/latest/developerguide/braket-devices.html" },
  { provider: "Rigetti", device: "Cepheus-1-108Q", system: "Rigetti Cepheus", maxShots: 50_000, qubits: 108, qubitsSource: "https://docs.aws.amazon.com/braket/latest/developerguide/braket-submit-tasks.html" },
];

const FIELDS = ["perTask", "perShot", "perHour"];
export const LOG_MAX = 200;

/**
 * Compare two AWS Braket price snapshots and list every price that moved.
 * A price missing on either side is not a change: the list may simply have failed to parse.
 * @param {{devices:Record<string, any>}|null} prev
 * @param {{devices:Record<string, any>, fetchedAt?:number}} next
 */
export function diffBraket(prev, next) {
  const out = [];
  if (!prev?.devices || !next?.devices) return out;
  const at = new Date(next.fetchedAt ?? Date.now()).toISOString();
  for (const d of AWS_DEVICES) {
    const a = prev.devices[d.device], b = next.devices[d.device];
    if (!a || !b) continue;
    for (const field of FIELDS) {
      const from = Number(a[field]), to = Number(b[field]);
      if (!(from > 0) || !(to > 0) || from === to) continue;
      out.push({ at, system: d.system, via: "AWS Braket", field, from, to, changePct: Math.round((to / from - 1) * 1000) / 10 });
    }
  }
  return out;
}

/**
 * Add new changes to the stored log, newest first. `since` is when tracking began and never moves.
 * @param {{since:string, changes:any[]}|null} log
 */
export function appendLog(log, changes, now = Date.now()) {
  const base = log?.since ? log : { since: new Date(now).toISOString(), changes: [] };
  return { since: base.since, changes: [...changes, ...(base.changes ?? [])].slice(0, LOG_MAX) };
}

/** Values from the AWS Braket pricing page on CHECKED, used until the first live refresh. */
const AWS_FALLBACK = {
  "IBEX-Q1": { perTask: 0.3, perShot: 0.0235, perHour: 4800 },
  "Forte-1": { perTask: 0.3, perShot: 0.08, perHour: 7000 },
  Emerald: { perTask: 0.3, perShot: 0.0016, perHour: 4000 },
  Garnet: { perTask: 0.3, perShot: 0.00145, perHour: 3000 },
  Aquila: { perTask: 0.3, perShot: 0.01, perHour: 2500 },
  "Cepheus-1-108Q": { perTask: 0.3, perShot: 0.000425, perHour: 4100 },
};

/** Hand-checked list prices outside AWS. perHour is the time-based rate converted to one hour. */
export const OTHER = [
  { provider: "IBM", system: "IBM Quantum (Pay-As-You-Go)", via: "IBM Quantum Platform", perHour: 96 * 60, hourKind: "runtime", note: "$96 per minute of QPU time, billed per second", source: "https://www.ibm.com/quantum/products" },
  { provider: "IBM", system: "IBM Quantum (Flex)", via: "IBM Quantum Platform", perHour: 72 * 60, hourKind: "runtime", commitment: true, note: "$72 per minute, from 400 minutes a year", source: "https://www.ibm.com/quantum/products" },
  { provider: "IBM", system: "IBM Quantum (Premium)", via: "IBM Quantum Platform", perHour: 48 * 60, hourKind: "runtime", commitment: true, note: "$48 per minute, from 5,200 minutes, on a rolling window", source: "https://www.ibm.com/quantum/products" },
  { provider: "Rigetti", system: "Rigetti Cepheus", via: "Azure Quantum", perHour: 0.02 * 100 * 3600, hourKind: "runtime", note: "$0.02 per 10 ms of job execution time", source: "https://learn.microsoft.com/en-us/azure/quantum/pricing" },
  { provider: "IonQ", system: "IonQ Aria 1", via: "Azure Quantum", retired: "2026", retiredSource: "https://ionq.com/quantum-systems/aria", qubits: 25, qubitsSource: "https://learn.microsoft.com/en-us/azure/quantum/pricing", perProgramMin: 12.4166, perProgramMinEm: 97.5, per1qGateShot: 0.00022, per2qGateShot: 0.000975, perHour: null, hourKind: null, note: "gate-based: $0.000220 per 1-qubit-gate shot, $0.000975 per 2-qubit-gate shot; minimum per program $97.50 with error mitigation, which is on by default, or $12.42 with it switched off. IonQ marks Aria as retired in 2026; the Azure price list still shows it, so the price stays here and the machine is left out of the calculators", source: "https://learn.microsoft.com/en-us/azure/quantum/pricing" },
  { provider: "IonQ", system: "IonQ Forte", via: "Azure Quantum", perProgramMin: 25.7899, perProgramMinEm: 168.195, per1qGateShot: 0.0001645, per2qGateShot: 0.001121, perHour: null, hourKind: null, note: "gate-based: $0.0001645 per 1-qubit-gate shot, $0.001121 per 2-qubit-gate shot; minimum per program $168.20 with error mitigation, which is on by default, or $25.79 with it switched off", source: "https://learn.microsoft.com/en-us/azure/quantum/pricing" },
  { provider: "Quantinuum", system: "Quantinuum H2 (Standard)", via: "Azure Quantum", perMonth: 125_000, perHour: null, hourKind: null, note: "monthly subscription, 10k HQCs", source: "https://learn.microsoft.com/en-us/azure/quantum/pricing" },
  { provider: "Quantinuum", system: "Quantinuum H2 (Premium)", via: "Azure Quantum", perMonth: 175_000, perHour: null, hourKind: null, note: "monthly subscription, 17k HQCs with priority access", source: "https://learn.microsoft.com/en-us/azure/quantum/pricing" },
  { provider: "Pasqal", system: "Pasqal Fresnel", via: "Azure Quantum", perHourEur: 3000, perHour: null, hourKind: null, note: "EUR 3,000 per QPU hour, priced in euros and not converted here", source: "https://learn.microsoft.com/en-us/azure/quantum/pricing" },
];

/**
 * Every machine that has been in the AWS Braket price list, read from all the versions of the list AWS has published
 * (the version index is HISTORY_SOURCE; read on HISTORY_CHECKED). listed = the day the first list with the machine was
 * published, gone = the day the first list without it was published, hourSince = the day a reserved-hour price first appeared
 * if that was later than the machine. device = the name in the list. Across these lists no price of any machine was changed.
 * AWS keeps retired machines in the list, so a machine without `gone` is not necessarily on sale.
 */
export const HISTORY_CHECKED = "2026-12-12";
export const HISTORY_SOURCE = "https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonBraket/index.json";
export const HISTORY_LISTS = { count: 35, first: "2020-08-13", last: "2026-09-11" };
export const AWS_HISTORY = [
  { provider: "D-Wave", device: "2000Q", listed: "2020-08-13", gone: "2022-11-17", perTask: 0.3, perShot: 0.00019 },
  { provider: "IonQ", device: "IonQdevice", listed: "2020-08-13", perTask: 0.3, perShot: 0.01 },
  { provider: "Rigetti", device: "Aspen-8", listed: "2020-08-13", gone: "2021-03-25", perTask: 0.3, perShot: 0.00035 },
  { provider: "D-Wave", device: "Advantage_system", listed: "2020-09-29", gone: "2022-11-17", perTask: 0.3, perShot: 0.00019 },
  { provider: "Rigetti", device: "Aspen-9", listed: "2021-03-25", gone: "2021-11-29", perTask: 0.3, perShot: 0.00035 },
  { provider: "Rigetti", device: "Aspen-10", listed: "2021-11-29", perTask: 0.3, perShot: 0.00035 },
  { provider: "Rigetti", device: "Aspen-11", listed: "2021-12-21", perTask: 0.3, perShot: 0.00035 },
  { provider: "Rigetti", device: "Aspen-M-1", listed: "2022-02-27", perTask: 0.3, perShot: 0.00035 },
  { provider: "OQC", device: "Lucy", listed: "2022-02-28", gone: "2024-06-28", perTask: 0.3, perShot: 0.00035 },
  { provider: "Xanadu", device: "Borealis", listed: "2022-08-15", gone: "2023-10-18", perTask: 0.3, perShot: 0.0002 },
  { provider: "Rigetti", device: "Aspen-M", listed: "2022-08-17", perTask: 0.3, perShot: 0.00035 },
  { provider: "Rigetti", device: "Aspen-M-2", listed: "2022-08-17", perTask: 0.3, perShot: 0.00035 },
  { provider: "QuEra", device: "Aquila", listed: "2022-11-17", perTask: 0.3, perShot: 0.01, perHour: 2500, hourSince: "2023-11-28" },
  { provider: "Rigetti", device: "Aspen-M-3", listed: "2023-01-17", gone: "2024-11-23", perTask: 0.3, perShot: 0.00035, perHour: 3000, hourSince: "2023-11-28" },
  { provider: "IonQ", device: "Aria-1", listed: "2023-10-18", perTask: 0.3, perShot: 0.03, perHour: 7000, hourSince: "2023-11-28" },
  { provider: "IonQ", device: "Aria-2", listed: "2023-10-18", perTask: 0.3, perShot: 0.03, perHour: 7000, hourSince: "2023-11-28" },
  { provider: "IonQ", device: "Harmony", listed: "2023-10-18", perTask: 0.3, perShot: 0.01 },
  { provider: "IQM", device: "Garnet", listed: "2024-05-22", perTask: 0.3, perShot: 0.00145, perHour: 3000 },
  { provider: "Rigetti", device: "Ankaa-2", listed: "2024-08-24", perTask: 0.3, perShot: 0.0009 },
  { provider: "IonQ", device: "Forte-1", listed: "2024-11-23", perTask: 0.3, perShot: 0.08, perHour: 7000 },
  { provider: "Rigetti", device: "Ankaa-3", listed: "2025-03-12", perTask: 0.3, perShot: 0.0009, perHour: 5750 },
  { provider: "IonQ", device: "Forte-Enterprise-1", listed: "2025-07-14", perTask: 0.3, perShot: 0.08, perHour: 7000 },
  { provider: "IQM", device: "Emerald", listed: "2025-07-17", perTask: 0.3, perShot: 0.0016, perHour: 4000 },
  { provider: "AQT", device: "IBEX-Q1", listed: "2025-11-18", perTask: 0.3, perShot: 0.0235, perHour: 4800 },
  { provider: "Rigetti", device: "Cepheus-1-108Q", listed: "2026-04-07", perTask: 0.3, perShot: 0.000425, perHour: 4100 },
];

/**
 * The price record of AWS Braket since its first price list. makers = one step line per maker: the per-shot price of
 * the machine it listed last (the dearer one when several arrive in one list); a step is written only where that price differs
 * from the one before. left = the day the maker's last machine went out of the list.
 * @param {{since:string, changes:any[]}|null} [log]  price changes our own reads have recorded since the archive was read
 */
export function quantumHistory(log = null) {
  const makers = [];
  for (const provider of [...new Set(AWS_HISTORY.map((d) => d.provider))]) {
    const own = AWS_HISTORY.filter((d) => d.provider === provider);
    const steps = [];
    for (const date of [...new Set(own.map((d) => d.listed))].sort()) {
      const group = own.filter((d) => d.listed === date), perShot = Math.max(...group.map((d) => d.perShot));
      if (steps.length && steps[steps.length - 1].perShot === perShot) continue;
      steps.push({ date, perShot, devices: group.filter((d) => d.perShot === perShot).map((d) => d.device) });
    }
    const left = own.every((d) => d.gone) ? own.map((d) => d.gone).sort().pop() : null;
    makers.push({ provider, machines: own.length, left, perShot: steps[steps.length - 1].perShot, steps });
  }
  return {
    source: HISTORY_SOURCE, checked: HISTORY_CHECKED, lists: HISTORY_LISTS, unit: "USD",
    machines: AWS_HISTORY.length,
    prices: AWS_HISTORY.reduce((n, d) => n + FIELDS.filter((f) => d[f] > 0).length, 0),
    moved: 0,
    watch: { since: log?.since ?? null, moved: log?.changes?.length ?? 0 },
    makers, devices: AWS_HISTORY,
    note: "Read from every version of the AWS Braket price list that AWS has published, " + HISTORY_LISTS.first + " to " + HISTORY_LISTS.last + ", on the date in checked. prices = the per-task, per-shot and reserved-hour prices of all machines; moved = how many of them were changed between two lists. watch = what our own reads, twice a day, have recorded since watch.since (the same log as changes in /v1/quantum). listed and gone are the days a list with or without the machine was published, not launch or retirement days. AWS keeps retired machines in the list, so a machine without gone is not necessarily on sale. makers[].steps = the per-shot price of the machine the maker listed last, written only where it differs from the step before. Other clouds are not in this record.",
  };
}

/**
 * Gate fidelities as the maker (or the cloud that sells the machine) states them: f1 = one-qubit gate, f2 = two-qubit gate.
 * Medians or averages from randomized benchmarking, measured by each maker in its own way and on its own date,
 * so they are comparable only roughly. Checked by hand on FIDELITY_CHECKED.
 */
export const FIDELITY_CHECKED = "2026-12-10";
export const FIDELITY = {
  "IonQ Forte": { f1: 0.9998, f2: 0.996, source: "https://ionq.com/quantum-systems/forte" },
  "IonQ Aria 1": { f1: 0.9994, f2: 0.994, source: "https://ionq.com/quantum-systems/aria" },
  "IQM Garnet": { f1: 0.9992, f2: 0.9951, source: "https://aws.amazon.com/braket/quantum-computers/iqm/" },
  "IQM Emerald": { f1: 0.9993, f2: 0.995, source: "https://aws.amazon.com/blogs/quantum-computing/amazon-braket-launches-new-54-qubit-superconducting-quantum-processor-from-iqm" },
  "Rigetti Cepheus": { f1: 0.999, f2: 0.995, source: "https://investors.rigetti.com/news-releases/news-release-details/rigetti-computing-reports-third-quarter-2026-financial-results" },
  "AQT IBEX-Q1": { f1: 0.99966, f2: 0.987, source: "https://quantumcomputingreport.com/amazon-braket-integrates-aqt-ibex-q1-securing-first-eu-hosted-trapped-ion-system/" },
};

/**
 * Machines that run analog programs, not circuits made of gates. Their price stays in the table,
 * and they are left out wherever gates are counted: a gate circuit cannot run on them.
 * @returns {{system:string, via:string, source:string}[]}
 */
export function analogSystems(systems) {
  return systems.filter((s) => s.analog).map((s) => ({ system: s.system, via: s.via, source: s.analogSource }));
}

/**
 * Systems the maker has retired. Their list price stays in the table while a cloud still publishes it,
 * but they are left out of every calculation: nobody should plan a run on a machine that is gone.
 * @returns {{system:string, via:string, retired:string, source:string}[]}
 */
export function retiredSystems(systems) {
  return systems.filter((s) => s.retired).map((s) => ({ system: s.system, via: s.via, retired: s.retired, source: s.retiredSource }));
}

/**
 * Which systems a circuit of `qubits` qubits fits on. A system with no qubit count of its own takes the count of the
 * same machine sold in another cloud; one with no known count stays in, because nothing says it is too small.
 * Physical qubits as the maker states them: a circuit can need more than its own width once it is mapped to the machine.
 * @returns {{fit:object[], tooSmall:{system:string, via:string, qubits:number}[]}}
 */
export function fitQubits(systems, qubits) {
  const known = (s) => s.qubits ?? systems.find((o) => o.system === s.system && o.qubits > 0)?.qubits ?? null;
  const fit = [], tooSmall = [];
  for (const s of systems) { if (s.retired) continue; const q = known(s); if (qubits > 0 && q != null && q < qubits) tooSmall.push({ system: s.system, via: s.via, qubits: q }); else fit.push(s); }
  return { fit, tooSmall };
}

/** How many tasks a run of `shots` shots has to be sent as: more than the machine takes in one task means several. */
export const tasksFor = (s, shots) => (s.maxShots > 0 ? Math.max(1, Math.ceil(shots / s.maxShots)) : 1);
/** The bill for `tasks` runs of `shots` shots on a system billed per task and shot: every task it is split into pays the task fee. */
export const shotBill = (s, tasks, shots) => tasks * (tasksFor(s, shots) * s.perTask + shots * s.perShot);

/** Share of shots in which no gate failed, if gate errors are independent: f1^gates1q * f2^gates2q. Readout is not counted. */
export function cleanShare(f, gates1q, gates2q) {
  return Math.pow(f.f1, gates1q) * Math.pow(f.f2, gates2q);
}

/**
 * The price of a shot in which no gate failed, for one task on every system that has a price per shot or per gate
 * and stated gate fidelities. halfDepth2q = two-qubit gates at which half the shots still have no gate error
 * (with these one-qubit gates). Cheapest clean shot first.
 */
export function cleanTable(systems, shots = 1000, gates1q = 0, gates2q = 0) {
  const r = (v, d) => Math.round(v * 10 ** d) / 10 ** d, rows = [];
  for (const s of systems) {
    const f = FIDELITY[s.system];
    if (!f || s.retired) continue;
    let cost = null;
    if (s.perTask > 0 && s.perShot > 0) cost = shotBill(s, 1, shots);
    else if (s.per1qGateShot > 0 && s.perProgramMin > 0) cost = gateCost(s, gates1q, gates2q, shots).cost;
    if (cost == null) continue;
    const share = cleanShare(f, gates1q, gates2q), left = 0.5 / Math.pow(f.f1, gates1q);
    rows.push({ system: s.system, via: s.via, cost: r(cost, 2), ...(tasksFor(s, shots) > 1 ? { tasks: tasksFor(s, shots) } : {}), cleanShare: r(share, 4), cleanShots: Math.floor(shots * share + 1e-9),
      perShot: r(cost / shots, 6), perCleanShot: r(cost / (shots * share), 6),
      halfDepth2q: left >= 1 ? 0 : Math.floor(Math.log(left) / Math.log(f.f2)), f1: f.f1, f2: f.f2, source: f.source });
  }
  return rows.sort((a, b) => a.perCleanShot - b.perCleanShot);
}

/**
 * Where a dearer, cleaner machine starts to give cheaper clean shots than a cheaper, noisier one.
 * For every pair billed per task and shot where one machine costs less for the task and the other states a better
 * two-qubit fidelity: the number of two-qubit gates from which the dearer one wins on price per clean shot.
 * A pair is left out if the dearer machine wins from the first gate, or only at a depth where it has less than one
 * clean shot left in the task: a crossing nobody can use. Machines billed per gate are not compared, their bill moves with depth.
 * @returns {{cheaper:string, cheaperVia:string, cleaner:string, cleanerVia:string, gates2q:number, cleanShare:number}[]}  shallowest crossing first
 */
export function cleanCross(systems, shots = 1000, gates1q = 0) {
  const rows = [], out = [];
  for (const s of systems) { const f = FIDELITY[s.system]; if (f && s.perTask > 0 && s.perShot > 0) rows.push({ s, f, cost: shotBill(s, 1, shots), k: Math.pow(f.f1, gates1q) }); }
  for (const a of rows) for (const b of rows) {
    if (!(a.cost < b.cost && b.f.f2 > a.f.f2)) continue;
    const g = Math.log((b.cost / b.k) / (a.cost / a.k)) / Math.log(b.f.f2 / a.f.f2);
    if (!(g > 0)) continue;
    const gates = Math.floor(g) + 1, share = b.k * Math.pow(b.f.f2, gates);
    if (shots * share < 1) continue;
    out.push({ cheaper: a.s.system, cheaperVia: a.s.via, cleaner: b.s.system, cleanerVia: b.s.via, gates2q: gates, cleanShare: Math.round(share * 1e4) / 1e4 });
  }
  return out.sort((x, y) => x.gates2q - y.gates2q);
}

/**
 * The clean-shot table turned around: how many shots to buy so that, on average, `clean` of them have no gate error,
 * and what they cost, split into as many tasks as the machine needs. Same rule as cleanTable: cleanShare = f1^gates1q * f2^gates2q.
 * A share so small that the task would pass a billion shots gives shots and cost of null.
 * @returns {{system:string, via:string, cleanShare:number, shots:number|null, cost:number|null, overhead:number|null, f1:number, f2:number, source:string}[]}  cheapest first
 */
export function cleanNeed(systems, clean = 1000, gates1q = 0, gates2q = 0) {
  const r = (v, d) => Math.round(v * 10 ** d) / 10 ** d, rows = [];
  for (const s of systems) {
    const f = FIDELITY[s.system];
    if (!f || s.retired) continue;
    const perTask = s.perTask > 0 && s.perShot > 0, perGate = s.per1qGateShot > 0 && s.perProgramMin > 0;
    if (!perTask && !perGate) continue;
    const share = cleanShare(f, gates1q, gates2q), raw = Math.ceil(clean / share - 1e-9), shots = raw <= 1e9 ? raw : null;
    const cost = shots == null ? null : perTask ? shotBill(s, 1, shots) : gateCost(s, gates1q, gates2q, shots).cost;
    rows.push({ system: s.system, via: s.via, cleanShare: r(share, 4), shots, ...(shots != null && tasksFor(s, shots) > 1 ? { tasks: tasksFor(s, shots) } : {}), cost: cost == null ? null : r(cost, 2),
      overhead: shots == null ? null : r(shots / clean, 2), f1: f.f1, f2: f.f2, source: f.source });
  }
  return rows.sort((a, b) => (a.cost ?? Infinity) - (b.cost ?? Infinity));
}

/**
 * The same systems with error mitigation on where the price list has a line for it: on the per-gate
 * rows the gate prices stay and the minimum per program rises. Azure Quantum has it on by default for IonQ,
 * so this is the bill a program gets unless it switches mitigation off. Rows without such a line are returned as they are.
 */
export function withMitigation(systems) {
  return systems.map((s) => (s.perProgramMinEm > 0 ? { ...s, perProgramMin: s.perProgramMinEm, mitigation: true } : s));
}

/**
 * Cost of one gate-billed program (IonQ on Azure): every gate is charged once per shot, with a minimum per program.
 * @param {{per1qGateShot:number, per2qGateShot:number, perProgramMin:number}} s
 * @returns {{cost:number, raw:number, atMinimum:boolean}}
 */
export function gateCost(s, gates1q, gates2q, shots) {
  const raw = shots * (gates1q * s.per1qGateShot + gates2q * s.per2qGateShot);
  const atMinimum = raw < s.perProgramMin;
  return { cost: atMinimum ? s.perProgramMin : raw, raw, atMinimum };
}

/**
 * What a budget buys on one system: the calculator turned around.
 * Billed per task and shot: shots per run once the task fee is paid; a run over the machine's limit is split into more tasks, each with its fee
 * (`sentAs` = how many tasks one run becomes), and a run under its minimum cannot be sent. Billed per gate: shots per program, where a
 * program that costs less than the minimum is charged the minimum. Billed by runtime: seconds of QPU time.
 * @param {object} s  one row of quantumTable().systems @param {number} usd  the whole budget @param {number} [tasks]  tasks (programs) it is split over
 * @returns {{kind:"shots", shots:number, spent:number, needs:number}|{kind:"seconds", seconds:number}|null}  needs = the least this system costs for these tasks
 */
export function budgetBuys(s, usd, tasks = 1, gates1q = 0, gates2q = 0) {
  const per = usd / tasks, c = (v) => Math.round(v * 100) / 100, EPS = 1e-9;
  if (s.perTask > 0 && s.perShot > 0) {
    const least = s.minShots ?? 1, full = s.maxShots > 0 ? Math.floor(per / (s.perTask + s.maxShots * s.perShot) + EPS) : 0;
    const left = per - full * (s.perTask + (s.maxShots ?? 0) * s.perShot), n = full * (s.maxShots ?? 0) + Math.max(0, Math.floor((left - s.perTask) / s.perShot + EPS));
    const shots = n < least ? 0 : n, sentAs = tasksFor(s, shots);
    return { kind: "shots", shots, ...(sentAs > 1 ? { sentAs } : {}), spent: shots ? c(shotBill(s, tasks, shots)) : 0, needs: c(shotBill(s, tasks, least)) };
  }
  if (s.per1qGateShot > 0 && s.per2qGateShot > 0 && s.perProgramMin > 0) {
    const gs = gates1q * s.per1qGateShot + gates2q * s.per2qGateShot, needs = c(tasks * s.perProgramMin);
    if (!(gs > 0)) return null; // no gates given: a shot costs nothing above the minimum, so there is no number to show
    if (per + EPS < s.perProgramMin) return { kind: "shots", shots: 0, spent: 0, needs };
    const shots = Math.floor(per / gs + EPS);
    return { kind: "shots", shots, spent: c(tasks * Math.max(s.perProgramMin, shots * gs)), needs };
  }
  // a plan with a minimum yearly commitment cannot be bought with a small budget
  if (s.perHour > 0 && s.hourKind === "runtime" && !s.commitment) return { kind: "seconds", seconds: Math.round((usd / s.perHour) * 3600 * 10) / 10 };
  return null;
}

/** budgetBuys for every system that has an answer: most shots first, then the ones billed by runtime. */
export function budgetTable(systems, usd, tasks = 1, gates1q = 0, gates2q = 0) {
  const gates = gates1q + gates2q > 0; // a circuit made of gates cannot run on an analog machine
  const rows = systems.filter((s) => !s.retired && !(gates && s.analog)).map((s) => ({ system: s.system, via: s.via, ...(s.analog ? { analog: true } : {}), ...budgetBuys(s, usd, tasks, gates1q, gates2q) })).filter((r) => r.kind);
  return [...rows.filter((r) => r.kind === "shots").sort((a, b) => b.shots - a.shots), ...rows.filter((r) => r.kind === "seconds").sort((a, b) => b.seconds - a.seconds)];
}

/** The machine a row belongs to: plans of one service ("IBM Quantum (Flex)") are one machine. Each has a page at /quantum/<machineSlug>. */
export const machineKey = (system) => String(system).replace(/ \(.*\)$/, "");
export const machineSlug = (system) => machineKey(system).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Shots per run from which `tasks` such runs cost as much as a reserved hour, each split over the machine's limit; 0 when the task fees alone do. */
export function breakEven(s, tasks = 1) {
  const per = s.perHour / tasks;
  if (!(per > s.perTask)) return 0;
  if (!(s.maxShots > 0)) return Math.ceil((per - s.perTask) / s.perShot - 1e-9);
  const full = Math.ceil(per / (s.perTask + s.maxShots * s.perShot) - 1e-9) - 1; // full tasks that still cost less than the hour
  const left = per - full * (s.perTask + s.maxShots * s.perShot);
  return full * s.maxShots + Math.max(1, Math.ceil((left - s.perTask) / s.perShot - 1e-9));
}

/**
 * A run paid per task and shot against one reserved hour of the same machine (AWS Braket sells both).
 * onDemand = the bill with every run split into as many tasks as the machine needs (shotBill). ofHour = onDemand / the reserved hour.
 * breakEvenShots = the shots per run from which the on-demand bill reaches the reserved hour (0 when the task fees alone already do);
 * breakEvenTasks = the tasks AWS would take them in, all runs together.
 * A reserved hour is cheaper only if the whole run fits in it; how many shots a machine takes in an hour is not in any price list.
 * Largest share of the hour first.
 */
export function reserveTable(systems, tasks = 1, shots = 1000) {
  return systems.filter((s) => !s.retired && s.hourKind === "reservation" && s.perHour > 0 && s.perTask > 0 && s.perShot > 0).map((s) => {
    const onDemand = Math.round(shotBill(s, tasks, shots) * 100) / 100, even = breakEven(s, tasks), sentAs = tasks * tasksFor(s, shots);
    return {
      system: s.system, via: s.via, ...(s.analog ? { analog: true } : {}),
      ...(sentAs > tasks ? { sentAs } : {}), onDemand, reservedHour: s.perHour, ofHour: Math.round((onDemand / s.perHour) * 1e4) / 1e4,
      cheaper: onDemand < s.perHour ? "onDemand" : "reservedHour",
      breakEvenShots: even, breakEvenTasks: even ? tasks * tasksFor(s, even) : 0,
    };
  }).sort((a, b) => b.ofHour - a.ofHour);
}

/**
 * Whole machines by the hour: what `hours` of each cost, and what the same money rents in H100s.
 * Machines sold by the reserved hour or by runtime; retired ones and rates that need a yearly commitment are left out.
 * h100s = GPUs for the same hours (the two hourly prices divided, so it does not depend on `hours`);
 * h100Hours = hours of one GPU. Both null without a GPU price. Cheapest first.
 * @param {object[]} systems  quantumTable().systems @param {number} [hours] @param {number|null} [gpuHour]  USD per H100 hour
 */
export function hoursTable(systems, hours = 24, gpuHour = null) {
  return systems.filter((s) => !s.retired && !s.commitment && s.perHour > 0).map((s) => ({
    system: s.system, via: s.via, hourKind: s.hourKind, ...(s.analog ? { analog: true } : {}),
    perHour: s.perHour, cost: Math.round(s.perHour * hours * 100) / 100,
    h100s: gpuHour > 0 ? Math.round(s.perHour / gpuHour) : null,
    h100Hours: gpuHour > 0 ? Math.round((s.perHour * hours) / gpuHour) : null,
  })).sort((a, b) => a.cost - b.cost);
}

/**
 * The same machine sold two ways: per task and shot (a + b per shot) and per gate with a minimum per program.
 * Returns where the cheaper one flips. Below minShots the per-task cloud is always cheaper, because the other
 * charges its minimum. Above it the per-gate cloud is cheaper while the gates of one shot cost less than
 * the shot fee plus the task fee spread over the shots.
 * @param {{perTask:number, perShot:number}} t  @param {{perProgramMin:number, per1qGateShot:number, per2qGateShot:number}} g
 */
export function twoClouds(t, g, gates1q, gates2q, shots) {
  const perTask = t.perTask + t.perShot * shots;
  const gateShot = gates1q * g.per1qGateShot + gates2q * g.per2qGateShot;
  const perGate = Math.max(g.perProgramMin, shots * gateShot);
  return {
    perTask, perGate, cheaper: perTask === perGate ? null : perTask < perGate ? "perTask" : "perGate",
    // shots per task where the minimum per program equals the per-task bill
    minShots: (g.perProgramMin - t.perTask) / t.perShot,
    // most two-qubit gates the per-gate cloud can carry and still be cheaper at this many shots (may be negative)
    maxGates2q: (t.perShot + t.perTask / shots - gates1q * g.per1qGateShot) / g.per2qGateShot,
  };
}

/**
 * Every machine sold in more than one cloud, with the bill for one task in each.
 * kind "gates": the other cloud bills per gate (see twoClouds). kind "runtime": the other cloud bills the seconds
 * a job runs, which no price list can predict, so the answer is the job time at which both bills are equal.
 * @param {object[]} systems  quantumTable().systems @param {number} [shots]  shots in one task
 */
export function sameMachine(systems, shots = 1000, gates1q = 0, gates2q = 0) {
  const c = (v) => Math.round(v * 100) / 100, out = [];
  for (const a of systems.filter((s) => s.perTask > 0 && s.perShot > 0)) {
    for (const b of systems.filter((s) => s.system === a.system && s.via !== a.via)) {
      const cost = shotBill(a, 1, shots);
      if (b.per1qGateShot > 0 && b.per2qGateShot > 0 && b.perProgramMin > 0) {
        const t = twoClouds(a, b, gates1q, gates2q, shots), lo = Math.min(t.perTask, t.perGate), hi = Math.max(t.perTask, t.perGate);
        out.push({ system: a.system, kind: "gates", clouds: [{ via: a.via, cost: c(t.perTask) }, { via: b.via, cost: c(t.perGate) }],
          cheaper: t.cheaper === "perTask" ? a.via : t.cheaper === "perGate" ? b.via : null, ratio: Math.round((hi / lo) * 100) / 100,
          minShots: Math.ceil(t.minShots), maxGates2q: shots >= t.minShots ? Math.max(0, Math.floor(t.maxGates2q)) : null });
      } else if (b.perHour > 0 && b.hourKind === "runtime") {
        const perSecond = b.perHour / 3600, sec = cost / perSecond;
        out.push({ system: a.system, kind: "runtime", clouds: [{ via: a.via, cost: c(cost) }, { via: b.via, perSecond: c(perSecond) }],
          breakEvenSeconds: Math.round(sec * 1000) / 1000, breakEvenMsPerShot: Math.round((sec / shots) * 1e6) / 1000 });
      }
    }
  }
  return out;
}

/**
 * Pull per-task, per-shot and reservation-hour prices for AWS_DEVICES out of AWS price list documents.
 * @param {any[]} docs  parsed AWS Price List JSON, one per region
 */
export function parseBraket(docs) {
  /** @type {Record<string, {perTask?:number, perShot?:number, perHour?:number}>} */
  const out = {};
  let publishedAt = null;
  const want = new Set(AWS_DEVICES.map((d) => d.device));
  for (const doc of docs) {
    if (doc?.publicationDate && (!publishedAt || doc.publicationDate > publishedAt)) publishedAt = doc.publicationDate;
    for (const [sku, p] of Object.entries(doc?.products ?? {})) {
      const dev = p.attributes?.devicename;
      if (!want.has(dev)) continue;
      const field = { "Quantum Task": "perTask", "Quantum Task-Shot": "perShot", "Quantum Reservation": "perHour" }[p.productFamily];
      if (!field) continue;
      for (const term of Object.values(doc.terms?.OnDemand?.[sku] ?? {})) {
        for (const d of Object.values(term.priceDimensions ?? {})) {
          const usd = Number(d.pricePerUnit?.USD);
          if (Number.isFinite(usd) && usd > 0) (out[dev] ??= {})[field] = usd;
        }
      }
    }
  }
  return { publishedAt, devices: out };
}

/** Fetch the AWS Braket price list (3 regions). @param {typeof fetch} fetchFn */
export async function fetchBraket(fetchFn) {
  const docs = [];
  for (const r of AWS_REGIONS) {
    const res = await fetchFn(`${AWS_PRICE}/${r}/index.json`);
    if (!res.ok) throw new Error(`aws price list ${r}: HTTP ${res.status}`);
    docs.push(await res.json());
  }
  const parsed = parseBraket(docs);
  if (Object.keys(parsed.devices).length < AWS_DEVICES.length / 2) throw new Error("aws price list: devices missing");
  return { ...parsed, fetchedAt: Date.now() };
}

/**
 * Build the public table. @param {{publishedAt?:string, fetchedAt?:number, devices:Record<string, any>}|null} live
 * @param {{index:number}|null} h100  current FLOPX H100 SXM index row, for scale
 * @param {{since:string, changes:any[]}|null} [log]  price changes recorded so far
 */
export function quantumTable(live, h100, log = null) {
  const aws = AWS_DEVICES.map((d) => {
    const v = { ...AWS_FALLBACK[d.device], ...(live?.devices?.[d.device] ?? {}) };
    return {
      provider: d.provider, system: d.system, via: "AWS Braket",
      perTask: v.perTask, perShot: v.perShot,
      cost1kShots: Math.round((v.perTask + 1000 * v.perShot) * 100) / 100,
      perHour: v.perHour, hourKind: "reservation",
      ...(d.maxShots ? { maxShots: d.maxShots } : {}), ...(d.minShots ? { minShots: d.minShots } : {}), limitsSource: LIMITS_SOURCE,
      qubits: d.qubits, qubitsSource: d.qubitsSource,
      perHourPerQubit: v.perHour > 0 ? Math.round((v.perHour / d.qubits) * 100) / 100 : null,
      ...(d.analog ? { analog: true, analogSource: d.analogSource } : {}),
      note: "on demand: per task + per shot; reserved: per hour (Braket Direct)" + (d.analog ? "; an analog machine: it runs analog programs (Analog Hamiltonian Simulation), not gate circuits, so it is left out wherever gates are counted" : ""),
      source: AWS_SOURCE, live: !!live?.devices?.[d.device],
    };
  });
  const systems = [...aws, ...OTHER.map((o) => ({ ...o, live: false }))].map((s) => (FIDELITY[s.system] ? { ...s, fidelity: FIDELITY[s.system] } : s));
  const hours = systems.map((s) => s.perHour).filter((x) => x > 0);
  const gpu = h100?.index ?? null;
  return {
    updatedAt: live?.fetchedAt ? new Date(live.fetchedAt).toISOString() : null,
    awsPublishedAt: live?.publishedAt ?? null,
    checked: CHECKED,
    fidelityChecked: FIDELITY_CHECKED,
    limitsChecked: LIMITS_CHECKED,
    unit: "USD",
    perHourRange: hours.length ? { min: Math.min(...hours), max: Math.max(...hours) } : null,
    h100SxmPerHour: gpu,
    multipleOfH100: gpu && hours.length ? { min: Math.round(Math.min(...hours) / gpu), max: Math.round(Math.max(...hours) / gpu) } : null,
    notes: [
      "List prices, not a spot market: they change rarely and are not part of the GPU index or the oracle.",
      "perHour is a reserved or runtime hour of a whole QPU. A QPU hour and a GPU hour do different work; the H100 figure is for scale only.",
      "AWS Braket prices refresh twice a day from the official AWS Price List API; other rows are checked by hand on the date in `checked`.",
      "perHourPerQubit divides the reserved hour by the physical qubits the maker states. Qubits differ in kind and quality between machines, so it is a size-adjusted price, not a ranking.",
      "maxShots and minShots are the most and the fewest shots AWS Braket takes in one on-demand task, read from the AWS quotas page on the date in limitsChecked. A missing one means the page states none. A larger run has to be sent as several tasks, and each pays the per-task fee.",
      "changes lists every AWS Braket price that moved between two of our reads since `changes.since`. An empty list means no price moved.",
    ],
    changes: { since: log?.since ?? null, tracked: aws.length * FIELDS.length, items: log?.changes ?? [] },
    systems,
  };
}
