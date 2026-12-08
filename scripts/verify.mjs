// Verify the FLOPX index against Robinhood Chain, trusting nothing but the chain and this open code.
//
//   node scripts/verify.mjs            # latest anchored oracle push
//   node scripts/verify.mjs 0x<tx>     # a specific oracle transaction
//
// 1. Reads the oracle transaction from a public Robinhood Chain RPC and takes the root from its input.
// 2. Downloads the list of runs for that root and checks that it hashes to the on-chain root.
// 3. Downloads every raw run and checks its SHA-256 against the list.
// 4. Recomputes the index of the pushed run from raw offers (computeIndex + smooth, method v2)
//    and compares it with the prices the same transaction wrote into the contract.
import { decodeFunctionData } from "viem";
import { ORACLE_ABI, gpuName } from "../src/oracle.js";
import { rpc } from "../src/swaps.js";
import { decodeAnchor, anchorRoot, sha256, recompute, lookback } from "../src/proof.js";

const API = process.env.FLOPX_API || "https://flopx.xyz";
// Names itself, so the API can tell a verifier from other callers. Our own runs set FLOPX_UA=flopx-check to stay out of the usage count.
const UA = { "user-agent": process.env.FLOPX_UA || "flopx-verify" };
// From method v4 a run reaches back 25 hours (a few hundred raw runs): when the API says slow down (429), wait and go on.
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

const anchors = await (await get("/v1/anchors?limit=1")).json();
const txHash = process.argv[2] || anchors.anchors[0]?.tx;
if (!txHash) { console.log("No anchored oracle push yet."); process.exit(1); }
console.log(`Oracle ${anchors.oracle}\nTransaction ${txHash}\n`);

// 1. the chain
const [tx, receipt] = await Promise.all([chain("eth_getTransactionByHash", [txHash]), chain("eth_getTransactionReceipt", [txHash])]);
check(!!tx && tx.to?.toLowerCase() === String(anchors.oracle).toLowerCase(), "transaction goes to the FLOPX oracle contract");
check(receipt?.status === "0x1", `transaction succeeded in block ${parseInt(receipt?.blockNumber ?? "0x0", 16)}`);
const anchor = decodeAnchor(tx.input);
if (!anchor) { check(false, "transaction input carries a FLOPX root"); process.exit(1); }
console.log(`     root ${anchor.root}\n     runs ${new Date(anchor.from).toISOString()} .. ${new Date(anchor.to).toISOString()}`);

// 2. the list of runs
const a = await (await get(`/v1/anchors/${anchor.root}`)).json();
const list = a.list.map(([ts, hash]) => ({ ts, hash }));
check(list.length > 0 && list[0].ts === anchor.from && list.at(-1).ts === anchor.to, `${list.length} runs, range matches the chain`);
check((await anchorRoot(list)) === anchor.root, "list of run hashes hashes to the on-chain root");

// 3. every raw run
const raw = new Map();
let bad = 0;
for (const r of list) {
  const s = await (await get(`/v1/raw/${r.ts}`)).text();
  if ((await sha256(s)) !== r.hash) bad++;
  raw.set(r.ts, s);
}
check(bad === 0, `every raw run matches its hash (${list.length - bad}/${list.length})`);

// 4. recompute the pushed prices
const { args: [ids, prices] } = decodeFunctionData({ abi: ORACLE_ABI, data: anchor.calldata });
// the contract stores whole seconds; find the run (unix ms) in that second
const sec = Number(prices[0].updatedAt);
const runTs = [...raw.keys()].find((ts) => Math.floor(ts / 1000) === sec)
  ?? (await (await get(`/v1/raw?from=${sec * 1000}&to=${sec * 1000 + 999}`)).json()).runs[0]?.[0];
if (!runTs) { check(false, `raw run for the pushed time ${new Date(sec * 1000).toISOString()} is published`); process.exit(1); }
if (!raw.has(runTs)) raw.set(runTs, await (await get(`/v1/raw/${runTs}`)).text());
// The runs the index of this one rests on: the hour before it, and from method v4 the 24 hours a price can be held.
const back = lookback(JSON.parse(raw.get(runTs)).method);
const before = [];
for (let from = runTs - back; from < runTs; ) { // the list is paged by 300
  const page = (await (await get(`/v1/raw?from=${from}&to=${runTs - 1}`)).json()).runs;
  before.push(...page);
  if (page.length < 300) break;
  from = page.at(-1)[0] + 1;
}
const earlier = [];
let badEarlier = 0;
for (const [ts, hash] of before) {
  const s = raw.get(ts) ?? await (await get(`/v1/raw/${ts}`)).text();
  if ((await sha256(s)) === hash) earlier.push(s); else badEarlier++;
}
check(badEarlier === 0, `the ${before.length} earlier runs the index rests on (${Math.round(back / 3_600_000)} h back) match their hashes`);
const rows = Object.fromEntries(recompute(raw.get(runTs), earlier).map((r) => [r.gpu, r]));
const e6 = (x) => BigInt(Math.round(x * 1e6));
let same = 0, baskets = 0;
for (let i = 0; i < ids.length; i++) {
  const gpu = gpuName(ids[i]), p = prices[i], r = rows[gpu];
  // Basket indices (IDX_*) are built from hourly index history, not from one run's raw offers: see /v1/baskets.
  if (gpu.startsWith("IDX_")) { baskets++; continue; }
  const ok = !!r && e6(r.index) === p.price && e6(r.min) === p.min && e6(r.max) === p.max && r.providers === Number(p.providers);
  if (ok) same++; else console.log(`     ${gpu}: on-chain $${Number(p.price) / 1e6}, recomputed ${r ? "$" + r.index : "missing"}`);
}
check(same === ids.length - baskets, `recomputed index equals the on-chain prices for ${same}/${ids.length - baskets} GPUs (run ${new Date(runTs).toISOString()}, ${earlier.length} earlier runs for smoothing)`);

console.log(failed ? `\n${failed} check(s) failed.` : "\nAll checks passed: the on-chain prices follow from the published raw offers.");
process.exit(failed ? 1 : 0);
