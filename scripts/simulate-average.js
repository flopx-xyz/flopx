// Run FlopxAverage on Robinhood Chain with eth_simulateV1. Nothing is sent and no key is used.
// Two copies are deployed inside the simulation only: one reads the live FlopxOracle, the other a test oracle
// whose price the script sets, so the averages can be checked against numbers worked out by hand.
// Usage: node scripts/simulate-average.js
import fs from "node:fs";
import solc from "solc";
import { encodeFunctionData, decodeFunctionResult, decodeErrorResult, encodeDeployData, getContractAddress, stringToHex, parseAbi } from "viem";

const RPC = "https://rpc.mainnet.chain.robinhood.com";
const ORACLE = process.env.ORACLE_ADDRESS || "0xc2d1cacea37a0bc7f25e3396f69608f52cab50d5";
const art = JSON.parse(fs.readFileSync(new URL("../contracts/FlopxAverage.json", import.meta.url), "utf8"));

// An oracle whose price anyone can set. It exists only inside the simulation.
const TEST_ORACLE = `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
contract TestOracle {
    mapping(bytes32 => uint64) private _p;
    mapping(bytes32 => uint32) private _t;
    error UnknownGpu(bytes32 gpu);
    function set(bytes32 gpu, uint64 price, uint32 updatedAt) external { _p[gpu] = price; _t[gpu] = updatedAt; }
    function getPrice(bytes32 gpu) external view returns (uint64, uint32) { if (_t[gpu] == 0) revert UnknownGpu(gpu); return (_p[gpu], _t[gpu]); }
}`;
const out = JSON.parse(solc.compile(JSON.stringify({ language: "Solidity", sources: { "TestOracle.sol": { content: TEST_ORACLE } },
  settings: { optimizer: { enabled: true, runs: 200 }, evmVersion: "shanghai", outputSelection: { "*": { "*": ["abi", "evm.bytecode.object"] } } } })));
const test = out.contracts["TestOracle.sol"].TestOracle;
const ORACLE_ABI = parseAbi(["function getPrice(bytes32 gpu) view returns (uint64 price, uint32 updatedAt)"]);

const rpc = async (method, params) => {
  const r = await (await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })).json();
  if (r.error) throw new Error(`${method}: ${r.error.message}`);
  return r.result;
};

const DEP = "0x00000000000000000000000000000000000f10d2", ANY = "0x00000000000000000000000000000000000000a7";
const TEST = getContractAddress({ from: DEP, nonce: 0n }), AVG = getContractAddress({ from: DEP, nonce: 1n }), LIVE = getContractAddress({ from: DEP, nonce: 2n });
const T0 = parseInt((await rpc("eth_getBlockByNumber", ["latest", false])).timestamp, 16) + 60;
const H100 = stringToHex("H100_SXM", { size: 32 }), NOPE = stringToHex("NOPE", { size: 32 }), USD = (x) => BigInt(Math.round(x * 1e6));
const HOUR = 3600;

const at = (to) => (functionName, args = [], from = ANY) => ({ from, to, data: encodeFunctionData({ abi: art.abi, functionName, args }) });
const avg = at(AVG), live = at(LIVE);
const set = (price, t) => ({ from: DEP, to: TEST, data: encodeFunctionData({ abi: test.abi, functionName: "set", args: [H100, USD(price), t] }) });
const time = (t) => ({ time: "0x" + t.toString(16) });
const blocks = [
  { blockOverrides: time(T0), calls: [
    { from: DEP, data: "0x" + test.evm.bytecode.object },                                                  // 0 the test oracle
    { from: DEP, data: encodeDeployData({ abi: art.abi, bytecode: art.bytecode, args: [TEST] }) },         // 1 an average over the test oracle
    { from: DEP, data: encodeDeployData({ abi: art.abi, bytecode: art.bytecode, args: [ORACLE] }) },       // 2 an average over the live oracle
    live("record", [H100]),                                                                                 // 3
    live("latest", [H100]),                                                                                 // 4
    { from: ANY, to: ORACLE, data: encodeFunctionData({ abi: ORACLE_ABI, functionName: "getPrice", args: [H100] }) }, // 5
    live("record", [NOPE]),                                                                                 // 6 a GPU the oracle does not have
    avg("average", [H100, HOUR]),                                                                           // 7 nothing recorded yet
    set(2, T0 - 60), avg("record", [H100]),                                                                 // 8, 9   $2.00 from T0 - 1 min
    avg("record", [H100]),                                                                                  // 10 the same price again
  ] },
  { blockOverrides: time(T0 + HOUR), calls: [set(3, T0 + HOUR - 60), avg("record", [H100])] },             // 11, 12  $3.00 an hour later
  { blockOverrides: time(T0 + 2 * HOUR), calls: [
    set(4, T0 + 2 * HOUR - 60), avg("record", [H100]),                                                      // 13, 14  $4.00 an hour after that
    avg("average", [H100, 2 * HOUR]),                                                                       // 15
    avg("average", [H100, HOUR]),                                                                           // 16
    avg("averageBetween", [H100, T0 - 60, T0 + HOUR - 60]),                                                 // 17 the hour when the price was $2.00
    avg("average", [H100, 24 * HOUR]),                                                                      // 18 further back than anything recorded
    avg("latest", [H100]),                                                                                  // 19
  ] },
  { blockOverrides: time(T0 + 5 * HOUR), calls: [
    avg("average", [H100, HOUR]),                                                                           // 20 three hours with no new price
    avg("record", [H100]),                                                                                  // 21 nothing newer to record
  ] },
];
const sim = await rpc("eth_simulateV1", [{ blockStateCalls: blocks, validation: false }, "latest"]);
const res = sim.flatMap((b) => b.calls);

let failed = 0;
const check = (ok, msg) => { console.log(`${ok ? "ok  " : "FAIL"} ${msg}`); if (!ok) failed++; };
const good = (i) => res[i].status === "0x1";
const val = (i, functionName, abi = art.abi) => decodeFunctionResult({ abi, functionName, data: res[i].returnData });
const err = (i) => { try { return decodeErrorResult({ abi: [...art.abi, ...test.abi], data: res[i].error?.data ?? res[i].returnData }).errorName; } catch { return good(i) ? "no revert" : "revert"; } };
const usd = (x) => "$" + (Number(x) / 1e6).toFixed(Number(x) % 10000 === 0 ? 2 : 6);

check(good(0) && good(1) && good(2), "both copies deployed in the simulation");
const [onchain, updatedAt] = val(5, "getPrice", ORACLE_ABI), kept = val(4, "latest");
check(good(3) && val(3, "record") === true && kept[0] === onchain && kept[1] === updatedAt && kept[2] === 1n,
  `live oracle ${ORACLE}: H100 SXM ${usd(onchain)} recorded, same price and run time as on-chain`);
check(!good(6) && err(6) === "UnknownGpu", `a GPU the oracle does not have is refused (${err(6)})`);
check(err(7) === "NoData", `no average before anything is recorded (${err(7)})`);
check(val(9, "record") === true && val(10, "record") === false, "a price is kept once: recording it again adds nothing");
check(val(12, "record") === true && val(14, "record") === true && val(19, "latest")[2] === 3n, "three prices kept: $2.00, $3.00, $4.00, an hour apart");
// By hand, in dollar-seconds: $2 holds from T0-60 to T0+3540, $3 to T0+7140, $4 after.
//   last 2 hours, T0 .. T0+7200:      2 x 3540 + 3 x 3600 + 4 x 60 = 18120 -> / 7200 = 2.516666
//   last hour,    T0+3600 .. T0+7200:            3 x 3540 + 4 x 60 = 10860 -> / 3600 = 3.016666
const two = val(15, "average"), one = val(16, "average"), flat = val(17, "averageBetween");
check(two[0] === 2_516_666n && two[1] === 3, `average over the last 2 hours is ${usd(two[0])}, on ${two[1]} prices (by hand: 18120 / 7200)`);
check(one[0] === 3_016_666n && one[1] === 2, `average over the last hour is ${usd(one[0])}, on ${one[1]} prices (by hand: 10860 / 3600)`);
check(flat[0] === USD(2) && flat[1] === 1, `average between two past moments, the hour at $2.00: ${usd(flat[0])}`);
check(err(18) === "NotEnoughHistory", `a window longer than the history is refused (${err(18)})`);
check(err(20) === "StalePrice", `three hours with no new price: the average is refused (${err(20)})`);
check(good(21) && val(21, "record") === false, "recording with nothing newer in the oracle adds nothing");
console.log(`     gas: first record ${parseInt(res[9].gasUsed)}, next record ${parseInt(res[12].gasUsed)}, average ${parseInt(res[16].gasUsed)}`);
console.log(failed ? `\n${failed} check(s) failed.` : "\nAll checks passed. Nothing was sent to the chain.");
process.exit(failed ? 1 : 0);
