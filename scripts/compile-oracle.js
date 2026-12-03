// Compile contracts/<Name>.sol with solc-js and write contracts/<Name>.json (abi, bytecode and the standard JSON input,
// which explorers accept for source verification).
// Usage: node scripts/compile-oracle.js [FlopxOracle|FlopxQuote]
import fs from "node:fs";
import solc from "solc";

const NAME = process.argv[2] || "FlopxOracle";
const src = fs.readFileSync(new URL(`../contracts/${NAME}.sol`, import.meta.url), "utf8");
const input = {
  language: "Solidity",
  sources: { [`${NAME}.sol`]: { content: src } },
  settings: { optimizer: { enabled: true, runs: 1000 }, evmVersion: "shanghai", outputSelection: { "*": { "*": ["abi", "evm.bytecode.object", "evm.deployedBytecode.object"] } } },
};
const out = JSON.parse(solc.compile(JSON.stringify(input)));
const errors = (out.errors || []).filter((e) => e.severity === "error");
for (const e of out.errors || []) console.error(e.formattedMessage);
if (errors.length) process.exit(1);
const c = out.contracts[`${NAME}.sol`][NAME];
fs.writeFileSync(new URL(`../contracts/${NAME}.json`, import.meta.url),
  JSON.stringify({ compiler: solc.version(), abi: c.abi, bytecode: "0x" + c.evm.bytecode.object, deployedBytecode: "0x" + c.evm.deployedBytecode.object, input }, null, 2) + "\n");
console.log(`ok: ${NAME} ${c.evm.bytecode.object.length / 2} bytes, solc ${solc.version()}`);
