// What launching FlopxOracleV2 would do, on the live chain, with the live index: deploy from the owner wallet, then two
// hourly pushes of every id from the updater. eth_simulateV1: nothing is sent and no key is used.
// Usage: node scripts/simulate-v2-live.mjs
import fs from "node:fs";
import { encodeDeployData, encodeFunctionData, decodeFunctionResult, getContractAddress } from "viem";
import { toPrices, gpuName, ORACLE_ABI } from "../src/oracle.js";
const RPC = "https://rpc.mainnet.chain.robinhood.com", OWNER = "0x363f561a75cde69e15306792c217a9c443c1cafe", V1 = "0xc2d1cacea37a0bc7f25e3396f69608f52cab50d5";
const rpc = async (method, params) => { const r = await (await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })).json(); if (r.error) throw new Error(r.error.message); return r.result; };
const { abi, bytecode } = JSON.parse(fs.readFileSync(new URL("../contracts/FlopxOracleV2.json", import.meta.url), "utf8"));
const updater = decodeFunctionResult({ abi: ORACLE_ABI, functionName: "updater", data: await rpc("eth_call", [{ to: V1, data: encodeFunctionData({ abi: ORACLE_ABI, functionName: "updater" }) }, "latest"]) });
// the ids and prices v1 holds now: the same set v2 would get
const [ids, prices] = decodeFunctionResult({ abi: ORACLE_ABI, functionName: "getAll", data: await rpc("eth_call", [{ to: V1, data: encodeFunctionData({ abi: ORACLE_ABI, functionName: "getAll" }) }, "latest"]) });
const rows = ids.map((id, i) => ({ gpu: gpuName(id), index: Number(prices[i].price) / 1e6, min: Number(prices[i].min) / 1e6, max: Number(prices[i].max) / 1e6, providers: prices[i].providers, available: prices[i].available }));
const nonce = parseInt(await rpc("eth_getTransactionCount", [OWNER, "latest"])), at = getContractAddress({ from: OWNER, nonce: BigInt(nonce) });
const push = (ms) => { const p = toPrices(rows, ms); return encodeFunctionData({ abi, functionName: "push", args: [p.map((x) => x.id), p.map((x) => x.price)] }); };
const H = 3_600_000, h = Math.floor(Date.now() / H) * H - H;
const calls = [{ from: OWNER, data: encodeDeployData({ abi, bytecode, args: [updater] }) }, { from: updater, to: at, data: push(h) }, { from: updater, to: at, data: push(h + H) },
  { from: OWNER, to: at, data: encodeFunctionData({ abi, functionName: "owner" }) }, { from: OWNER, to: at, data: encodeFunctionData({ abi, functionName: "updater" }) }, { from: OWNER, to: at, data: encodeFunctionData({ abi, functionName: "averageFixing", args: [ids[0], h / H, h / H + 1] }) }];
const res = (await rpc("eth_simulateV1", [{ blockStateCalls: [{ calls }], validation: false }, "latest"]))[0].calls;
const gwei = parseInt(await rpc("eth_gasPrice", [])) / 1e9, eth = (g) => ((g * gwei) / 1e9).toFixed(6), gas = res.map((c) => parseInt(c.gasUsed));
const ok = res.every((c) => c.status === "0x1"), dec = (fn, i) => decodeFunctionResult({ abi, functionName: fn, data: res[i].returnData });
console.log(ok ? "every call succeeds" : "FAILED: " + res.map((c) => c.status + (c.error?.message ?? "")).join(", "));
console.log(`gas price ${gwei} gwei, ${ids.length} ids`);
console.log(`deploy      ${gas[0]} gas = ${eth(gas[0])} ETH`);
console.log(`first push  ${gas[1]} gas = ${eth(gas[1])} ETH`);
console.log(`hourly push ${gas[2]} gas = ${eth(gas[2])} ETH, ${eth(gas[2] * 24)} ETH a day`);
if (ok) console.log(`owner ${dec("owner", 3)}\nupdater ${dec("updater", 4)}\naverage of two hours for ${gpuName(ids[0])}: ${dec("averageFixing", 5)}`);
process.exit(ok ? 0 : 1);
