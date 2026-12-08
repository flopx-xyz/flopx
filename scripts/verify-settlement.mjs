// Check a FLOPX settlement price against Robinhood Chain, trusting nothing but the chain and this open code.
//
//   node scripts/verify-settlement.mjs H100_SXM 2026-12-05T12:00Z 1h     # ask the API and check the answer
//   node scripts/verify-settlement.mjs --file answer.json                # check an answer somebody sent you
//
// 1. Every oracle transaction the answer cites: read it from a public Robinhood Chain RPC, take the root from
//    its input, download the list of runs for that root and check that the list hashes to the root.
// 2. Every run the answer uses: its hash must be in the list of its anchor, and the raw run must hash to it.
// 3. Recompute the index of every run from the raw offers (computeIndex + smooth) and compare.
// 4. Apply the rule (last run, or the mean over the window) and compare with the price.
import { readFileSync } from "node:fs";
import { rpc } from "../src/swaps.js";
import { decodeAnchor, anchorRoot, sha256, recompute, lookback } from "../src/proof.js";

const API = process.env.FLOPX_API || "https://flopx.xyz";
// Names itself, so the API can tell a verifier from other callers. Our own runs set FLOPX_UA=flopx-check to stay out of the usage count.
const UA = { "user-agent": process.env.FLOPX_UA || "flopx-verify" };
// A 24h window is a few hundred requests: when the API says slow down (429), wait and go on.
const get = async (path) => {
  for (let i = 0; ; i++) {
    const r = await fetch(API + path, { headers: UA });
    if (r.status === 429 && i < 12) { await new Promise((ok) => setTimeout(ok, Math.min(60, Number(r.headers.get("retry-after")) || 10) * 1000)); continue; }
    if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
    return r;
  }
};
const chain = async (method, params) => { const r = await rpc(fetch, { jsonrpc: "2.0", id: 1, method, params }, 5); if (r.error) throw new Error(r.error.message); return r.result; };
let failed = 0;
const check = (ok, msg) => { console.log(`${ok ? "ok  " : "FAIL"} ${msg}`); if (!ok) failed++; };
const r4 = (x) => Math.round(x * 1e4) / 1e4;

const args = process.argv.slice(2);
let s;
if (args[0] === "--file") s = JSON.parse(readFileSync(args[1], "utf8"));
else {
  const [gpu, at, window = "run"] = args;
  if (!gpu || !at) { console.log("usage: node scripts/verify-settlement.mjs <gpu> <time, UTC> [run|1h|24h]\n       node scripts/verify-settlement.mjs --file answer.json"); process.exit(2); }
  s = await (await get(`/v1/settlement?gpu=${encodeURIComponent(gpu)}&at=${encodeURIComponent(at)}&window=${window}`)).json();
}
console.log(`${s.label} at ${s.at}, window ${s.window}: $${s.price} per GPU-hour\n${s.runs} runs, ${s.from} .. ${s.to}, proof ${s.proof.status}\n`);
const oracle = String((await (await get("/v1/oracle")).json()).address || "").toLowerCase();

// 1. the chain
const lists = [];
for (const a of s.proof.anchors) {
  const tx = await chain("eth_getTransactionByHash", [a.tx]);
  const onchain = tx ? decodeAnchor(tx.input) : null;
  const ok = !!onchain && tx.to?.toLowerCase() === oracle && onchain.root === a.root;
  const list = ok ? (await (await get(`/v1/anchors/${a.root}`)).json()).list.map(([ts, hash]) => ({ ts, hash })) : [];
  check(ok && (await anchorRoot(list)) === a.root, `tx ${a.tx.slice(0, 12)}… goes to the oracle and carries root ${a.root.slice(0, 12)}…, which the list of ${list.length} runs hashes to`);
  lists.push(new Map(list.map((r) => [r.ts, r.hash])));
}

// 2. every run under its anchor, every raw run under its hash
const raw = new Map();
const load = async (ts) => { if (!raw.has(ts)) raw.set(ts, await (await get(`/v1/raw/${ts}`)).text()); return raw.get(ts); };
let under = 0, hashed = 0;
for (const [ts, , hash, i] of s.proof.runs) {
  if (i != null && lists[i]?.get(ts) === hash) under++;
  if (hash && (await sha256(await load(ts))) === hash) hashed++;
}
check(hashed === s.proof.runs.length, `raw run matches its hash for ${hashed}/${s.proof.runs.length} runs`);
check(under === s.proof.anchoredRuns, `${under} runs are under an on-chain root (the answer says ${s.proof.anchoredRuns}${s.proof.pendingRuns ? `, ${s.proof.pendingRuns} wait for the next oracle push` : ""})`);

// 3. recompute every run. The index is smoothed over the hour before, and from method v4 a price can be held
//    for 24 hours on top of that, so those runs are needed as well.
const first = s.proof.runs[0][0], last = s.proof.runs.at(-1)[0];
const back = Math.max(...await Promise.all([first, last].map(async (ts) => lookback(JSON.parse(await load(ts)).method))));
const around = [];
const good = new Map(); // ts -> raw run, hash checked once
for (let from = first - back; from <= last; ) { // the list is paged by 300
  const page = (await (await get(`/v1/raw?from=${from}&to=${last}`)).json()).runs;
  around.push(...page);
  if (page.length < 300) break;
  from = page.at(-1)[0] + 1;
}
let same = 0, smoothing = 0;
for (const [ts, idx, hash] of s.proof.runs) {
  if (!hash) continue;
  const earlier = [];
  for (const [t, h] of around) {
    if (!(t < ts && ts - t <= back)) continue;
    if (!good.has(t)) { const d = await load(t); good.set(t, (await sha256(d)) === h ? d : null); }
    if (good.get(t)) earlier.push(good.get(t));
  }
  smoothing = Math.max(smoothing, earlier.length);
  const row = recompute(await load(ts), earlier).find((r) => r.gpu === s.gpu);
  if (row && r4(row.index) === idx) same++; else console.log(`     ${new Date(ts).toISOString()}: answer $${idx}, recomputed ${row ? "$" + r4(row.index) : "missing"}`);
}
check(same === s.proof.runs.length, `index recomputed from raw offers equals the answer for ${same}/${s.proof.runs.length} runs (up to ${smoothing} earlier runs each, ${Math.round(back / 3_600_000)} h back)`);

// 4. the rule
const vals = s.proof.runs.map((r) => r[1]);
check(r4(vals.reduce((a, b) => a + b, 0) / vals.length) === s.price, `${s.rule}: $${s.price}`);

console.log(failed ? `\n${failed} check(s) failed.` : s.proof.status === "anchored" ? "\nVerified: the price follows from data whose hashes are on Robinhood Chain." : `\nChecks passed, but the proof is ${s.proof.status}: not every run is under an on-chain root yet.`);
process.exit(failed ? 1 : 0);
