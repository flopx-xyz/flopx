// Simulate FlopxOracleV2 on Robinhood Chain with eth_simulateV1: deploy code via state override, push runs across
// three hours, read latest prices and fixings back. Nothing is sent; no key is used.
// Usage: node scripts/compile-oracle.js FlopxOracleV2 && node scripts/simulate-oracle-v2.js
import fs from "node:fs";
import { encodeFunctionData, decodeFunctionResult, pad } from "viem";
const { toPrices, gpuId, gpuName } = await import("../src/oracle.js");
const art = JSON.parse(fs.readFileSync(new URL("../contracts/FlopxOracleV2.json", import.meta.url), "utf8"));
const abi = art.abi;
const RPC = "https://rpc.mainnet.chain.robinhood.com";
const ORA = "0x00000000000000000000000000000000f10f0002", UPD = "0x00000000000000000000000000000000000000aa", OWN = "0x00000000000000000000000000000000000000bb", BAD = "0x00000000000000000000000000000000000000cc";
const HOUR = 3_600_000;
const h0 = Math.floor((Date.now() - 4 * HOUR) / HOUR) * HOUR; // start of an hour, four hours ago
const hourIdx = (ms) => Math.floor(ms / HOUR);
const row = (gpu, index, available = 5) => ({ gpu, index, min: index * 0.9, max: index * 1.2, providers: 3, available });
// hour A: two runs (first is the fixing); hour B: nothing; hour C: one run; plus a basket and a late (older) run
const runA1 = toPrices([row("H100_SXM", 2.5), row("RTX4090", 0.4, null), row("IDX_COMPUTE", 98.52, null)], h0 + 60_000);
const runA2 = toPrices([row("H100_SXM", 2.7)], h0 + 20 * 60_000);
const runC = toPrices([row("H100_SXM", 3.1), row("RTX4090", 0.44, null)], h0 + 2 * HOUR + 5 * 60_000);
const late = toPrices([row("H100_SXM", 9.99)], h0 + 30 * 60_000);
const A = hourIdx(h0), B = A + 1, C = A + 2;
const H100 = gpuId("H100_SXM");
const enc = (functionName, args = []) => encodeFunctionData({ abi, functionName, args });
const push = (r) => enc("push", [r.map((x) => x.id), r.map((x) => x.price)]);
const call = (from, data) => ({ from, to: ORA, data });
const calls = [
  call(UPD, push(runA1)), call(UPD, push(runA2)), call(UPD, push(runC)), call(UPD, push(late)), call(BAD, push(runA1)),
  call(OWN, enc("getAll")),                                  // 5
  call(OWN, enc("getPrice", [H100])),                        // 6
  call(OWN, enc("getFixing", [H100, A])),                    // 7
  call(OWN, enc("getFixing", [H100, B])),                    // 8 reverts: no fixing
  call(OWN, enc("fixingAtOrBefore", [H100, B, 6])),          // 9 falls back to A
  call(OWN, enc("fixingAtOrBefore", [H100, C + 5, 24])),     // 10 future hour: latest fixing C
  call(OWN, enc("averageFixing", [H100, A, C])),             // 11 (2.5 + 3.1) / 2, count 2
  call(OWN, enc("getFixing", [gpuId("IDX_COMPUTE"), A])),    // 12
  call(OWN, enc("lastFixingHour", [H100])),                  // 13
  call(OWN, enc("fixingAtOrBefore", [H100, C + 30, 6])),     // 14 reverts: too far back
];
const body = { jsonrpc: "2.0", id: 1, method: "eth_simulateV1", params: [{ blockStateCalls: [{
  stateOverrides: { [ORA]: { code: art.deployedBytecode, state: { [pad("0x0", { size: 32 })]: pad(OWN, { size: 32 }), [pad("0x1", { size: 32 })]: pad(UPD, { size: 32 }) } } },
  calls }], validation: false }, "latest"] };
const r = await (await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })).json();
if (r.error) { console.log("RPC error", r.error); process.exit(1); }
const res = r.result[0].calls;
const dec = (functionName, i) => decodeFunctionResult({ abi, functionName, data: res[i].returnData });
let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok   " : "FAIL ") + what); if (!ok) failed++; };
const okTx = (i) => res[i].status === "0x1";

check(okTx(0) && res[0].logs.length === 6, `first run of hour A: 3 prices + 3 fixings (gas ${parseInt(res[0].gasUsed)})`);
check(okTx(1) && res[1].logs.length === 1, `second run of hour A moves the price only, no new fixing (gas ${parseInt(res[1].gasUsed)})`);
check(okTx(2) && res[2].logs.length === 4, `run of hour C: 2 prices + 2 fixings (gas ${parseInt(res[2].gasUsed)})`);
check(okTx(3) && res[3].logs.length === 0, "an older run is skipped");
check(!okTx(4), "a non-updater cannot push");
const [ids, prices] = dec("getAll", 5);
check(ids.map(gpuName).join() === "H100_SXM,RTX4090,IDX_COMPUTE" && Number(prices[0].price) === 3_100_000, "getAll: three ids, H100 latest is 3.10");
check(Number(dec("getPrice", 6)[0]) === 3_100_000, "getPrice H100 = 3.10");
const fA = dec("getFixing", 7);
check(Number(fA.price) === 2_500_000 && fA.updatedAt === Math.floor((h0 + 60_000) / 1000) && fA.providers === 3 && fA.available === 5 && Number(fA.min) === 2_250_000, "fixing of hour A is the FIRST run (2.50), not the later 2.70, with range and availability");
check(!okTx(8), "hour B has no fixing: getFixing reverts");
const fb = dec("fixingAtOrBefore", 9);
check(Number(fb[0]) === 2_500_000 && fb[1] === A, "fixingAtOrBefore(B) falls back to hour A");
const fut = dec("fixingAtOrBefore", 10);
check(Number(fut[0]) === 3_100_000 && fut[1] === C, "fixingAtOrBefore(a future hour) gives the latest fixing, hour C");
const avg = dec("averageFixing", 11);
check(Number(avg[0]) === 2_800_000 && avg[1] === 2, "averageFixing(A..C) = 2.80 over 2 hours with a fixing");
check(Number(dec("getFixing", 12).price) === 98_520_000, "basket IDX_COMPUTE fixing = 98.52");
check(dec("lastFixingHour", 13) === C, "lastFixingHour = C");
check(!okTx(14), "fixingAtOrBefore reverts when the nearest fixing is further back than maxBack");
console.log(failed ? `\n${failed} check(s) failed.` : "\nAll checks passed.");
process.exit(failed ? 1 : 0);
