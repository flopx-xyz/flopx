// Compile contracts/FlopxOracle.sol with solc-js and write contracts/FlopxOracle.json (abi + bytecode).
// Usage: node scripts/compile-oracle.js
import fs from "node:fs";
import solc from "solc";

const src = fs.readFileSync(new URL("../contracts/FlopxOracle.sol", import.meta.url), "utf8");
const input = {
  language: "Solidity",
  sources: { "FlopxOracle.sol": { content: src } },
  settings: { optimizer: { enabled: true, runs: 1000 }, evmVersion: "shanghai", outputSelection: { "*": { "*": ["abi", "evm.bytecode.object", "evm.deployedBytecode.object"] } } },
};
const out = JSON.parse(solc.compile(JSON.stringify(input)));
const errors = (out.errors || []).filter((e) => e.severity === "error");
for (const e of out.errors || []) console.error(e.formattedMessage);
if (errors.length) process.exit(1);
const c = out.contracts["FlopxOracle.sol"].FlopxOracle;
fs.writeFileSync(new URL("../contracts/FlopxOracle.json", import.meta.url),
  JSON.stringify({ compiler: solc.version(), abi: c.abi, bytecode: "0x" + c.evm.bytecode.object, deployedBytecode: "0x" + c.evm.deployedBytecode.object }, null, 2) + "\n");
console.log(`ok: ${c.evm.bytecode.object.length / 2} bytes, solc ${solc.version()}`);
