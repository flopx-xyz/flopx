// Simulate FlopxOracle on Robinhood Chain with eth_simulateV1: deploy code via state override, push twice, read back.
// Nothing is sent; no key is used. Usage: node scripts/simulate-oracle.js
import fs from "node:fs";
import { encodeFunctionData, decodeFunctionResult, pad } from "viem";
const { ORACLE_ABI, toPrices, gpuName } = await import("../src/oracle.js");
const art = JSON.parse(fs.readFileSync(new URL("../contracts/FlopxOracle.json", import.meta.url), "utf8"));
const RPC = "https://rpc.mainnet.chain.robinhood.com";
const ORA = "0x00000000000000000000000000000000f10f0001", UPD = "0x00000000000000000000000000000000000000aa", OWN = "0x00000000000000000000000000000000000000bb", BAD = "0x00000000000000000000000000000000000000cc";
const now = Date.now() - 600_000;
const run1 = toPrices([{ gpu: "H100_SXM", index: 2.56, min: 2.5, max: 2.8, providers: 2, available: 6 }, { gpu: "RTX4090", index: 0.393, min: 0.34, max: 0.6, providers: 2, available: null }], now);
const run2 = toPrices([{ gpu: "H100_SXM", index: 2.61, min: 2.5, max: 2.8, providers: 2, available: 4 }], now + 300_000);
const old = toPrices([{ gpu: "H100_SXM", index: 9.99, min: 1, max: 10, providers: 1, available: 1 }], now - 300_000);
const push = (r) => encodeFunctionData({ abi: ORACLE_ABI, functionName: "push", args: [r.map((x) => x.id), r.map((x) => x.price)] });
const call = (from, data) => ({ from, to: ORA, data });
const calls = [
  call(UPD, push(run1)), call(UPD, push(run2)), call(UPD, push(old)), call(BAD, push(run1)),
  call(OWN, encodeFunctionData({ abi: ORACLE_ABI, functionName: "getAll" })),
  call(OWN, encodeFunctionData({ abi: ORACLE_ABI, functionName: "getPrice", args: [run1[0].id] })),
];
const body = { jsonrpc: "2.0", id: 1, method: "eth_simulateV1", params: [{ blockStateCalls: [{
  stateOverrides: { [ORA]: { code: art.deployedBytecode, state: { [pad("0x0", { size: 32 })]: pad(OWN, { size: 32 }), [pad("0x1", { size: 32 })]: pad(UPD, { size: 32 }) } } },
  calls }], validation: false }, "latest"] };
const r = await (await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })).json();
if (r.error) { console.log("RPC error", r.error); process.exit(1); }
const res = r.result[0].calls;
console.log("push1", res[0].status, "gas", parseInt(res[0].gasUsed), "logs", res[0].logs.length);
console.log("push2", res[1].status, "gas", parseInt(res[1].gasUsed), "logs", res[1].logs.length);
console.log("old (should skip, 0 logs)", res[2].status, "logs", res[2].logs.length);
console.log("non-updater (should revert 0x0)", res[3].status);
const [ids, prices] = decodeFunctionResult({ abi: ORACLE_ABI, functionName: "getAll", data: res[4].returnData });
ids.forEach((id, i) => console.log(gpuName(id), Number(prices[i].price) / 1e6, "avail", prices[i].available, "at", prices[i].updatedAt));
console.log("getPrice H100", decodeFunctionResult({ abi: ORACLE_ABI, functionName: "getPrice", data: res[5].returnData }));
