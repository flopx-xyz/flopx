// Deploy FlopxOracle to Robinhood Chain from YOUR wallet. The key is read from the environment and never written anywhere.
//
//   1. Make a fresh "updater" wallet that only pays gas for pushes (put ~0.002 ETH on it). Keep the deployer key separate.
//   2. PowerShell:  $env:DEPLOYER_KEY = "0x..."; node scripts/deploy-oracle.js 0xUPDATER_ADDRESS
//   3. npx wrangler secret put ORACLE_ADDRESS   (the address printed below)
//      npx wrangler secret put ORACLE_KEY       (the UPDATER's private key)
//   The cron starts pushing within 5 minutes. Check https://flopx.xyz/v1/oracle and the explorer.
import fs from "node:fs";
import { createPublicClient, createWalletClient, http, isAddress } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { robinhood } from "../src/oracle.js";

const updater = process.argv[2];
const NAME = process.argv[3] || "FlopxOracle"; // or FlopxOracleV2 (hourly fixings): compile it first with scripts/compile-oracle.js FlopxOracleV2
const key = process.env.DEPLOYER_KEY;
if (!isAddress(updater || "") || !key) {
  console.error("usage: DEPLOYER_KEY=0x... node scripts/deploy-oracle.js <updater address> [FlopxOracle|FlopxOracleV2]");
  process.exit(1);
}
const art = JSON.parse(fs.readFileSync(new URL(`../contracts/${NAME}.json`, import.meta.url), "utf8"));
const account = privateKeyToAccount(/** @type {`0x${string}`} */ (key.startsWith("0x") ? key : "0x" + key));
const pub = createPublicClient({ chain: robinhood, transport: http() });
const wallet = createWalletClient({ account, chain: robinhood, transport: http() });

console.log(`deployer ${account.address}, balance ${Number(await pub.getBalance({ address: account.address })) / 1e18} ETH`);
console.log(`updater  ${updater}`);
const hash = await wallet.deployContract({ abi: art.abi, bytecode: art.bytecode, args: [updater] });
console.log(`tx ${hash}`);
const rc = await pub.waitForTransactionReceipt({ hash });
if (rc.status !== "success") { console.error("deploy reverted"); process.exit(1); }
console.log(`\n${NAME} deployed at ${rc.contractAddress}  (gas ${rc.gasUsed})`);
console.log(`next: npx wrangler secret put ORACLE_ADDRESS  ->  ${rc.contractAddress}`);
console.log(`      npx wrangler secret put ORACLE_KEY      ->  the updater's private key`);
