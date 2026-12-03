// Deploy the FlopxQuote example (contracts/FlopxQuote.sol) pointing at the live FlopxOracle.
// Pays gas from the oracle wallet (.wrangler/oracle.key); the contract has no owner and holds no funds.
// Usage: node scripts/compile-oracle.js FlopxQuote && node scripts/deploy-quote.js
import fs from "node:fs";
import { createPublicClient, createWalletClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { robinhood } from "../src/oracle.js";

const ORACLE = "0xc2d1cacea37a0bc7f25e3396f69608f52cab50d5";
const key = /** @type {`0x${string}`} */ (fs.readFileSync(new URL("../.wrangler/oracle.key", import.meta.url), "utf8").trim());
const account = privateKeyToAccount(key);
const pub = createPublicClient({ chain: robinhood, transport: http() });
const wallet = createWalletClient({ account, chain: robinhood, transport: http() });
const art = JSON.parse(fs.readFileSync(new URL("../contracts/FlopxQuote.json", import.meta.url), "utf8"));
const hash = await wallet.deployContract({ abi: art.abi, bytecode: art.bytecode, args: [ORACLE] });
console.log("deploy tx:", hash);
const rc = await pub.waitForTransactionReceipt({ hash });
if (rc.status !== "success" || !rc.contractAddress) throw new Error("deploy reverted");
console.log("FlopxQuote:", rc.contractAddress, "gas:", rc.gasUsed);
