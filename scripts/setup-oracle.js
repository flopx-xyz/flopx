// One-shot oracle setup with a fresh, dedicated wallet. The private key is never printed.
//
//   node scripts/setup-oracle.js init                 -> creates .wrangler/oracle.key (gitignored), prints the ADDRESS to fund
//   node scripts/setup-oracle.js status               -> address and balance
//   node scripts/setup-oracle.js deploy [0xOWNER]     -> deploys FlopxOracle from that wallet (updater = itself),
//                                                       optionally hands ownership to 0xOWNER, then stores
//                                                       ORACLE_ADDRESS and ORACLE_KEY as Cloudflare Worker secrets.
// The key file stays on this machine as a backup (leftover gas can be recovered with it). Delete it if you prefer:
// the owner can always rotate the updater with setUpdater().
import fs from "node:fs";
import { spawnSync } from "node:child_process";
import { createPublicClient, createWalletClient, http, isAddress, formatEther } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { robinhood, ORACLE_ABI } from "../src/oracle.js";

const KEY_FILE = new URL("../.wrangler/oracle.key", import.meta.url);
const [cmd, ownerArg] = process.argv.slice(2);
const pub = createPublicClient({ chain: robinhood, transport: http() });
const readKey = () => /** @type {`0x${string}`} */ (fs.readFileSync(KEY_FILE, "utf8").trim());

if (cmd === "init") {
  if (fs.existsSync(KEY_FILE)) { console.log("key already exists, not overwriting"); }
  else { fs.mkdirSync(new URL(".", KEY_FILE), { recursive: true }); fs.writeFileSync(KEY_FILE, generatePrivateKey() + "\n", { mode: 0o600 }); }
  console.log("oracle wallet:", privateKeyToAccount(readKey()).address);
} else if (cmd === "status") {
  const a = privateKeyToAccount(readKey()).address;
  console.log("oracle wallet:", a, "balance:", formatEther(await pub.getBalance({ address: a })), "ETH");
} else if (cmd === "deploy") {
  if (ownerArg && !isAddress(ownerArg)) throw new Error("bad owner address");
  const key = readKey(), account = privateKeyToAccount(key);
  const wallet = createWalletClient({ account, chain: robinhood, transport: http() });
  const bal = await pub.getBalance({ address: account.address });
  if (bal === 0n) throw new Error(`fund ${account.address} first`);
  const art = JSON.parse(fs.readFileSync(new URL("../contracts/FlopxOracle.json", import.meta.url), "utf8"));
  const hash = await wallet.deployContract({ abi: art.abi, bytecode: art.bytecode, args: [account.address] });
  console.log("deploy tx:", hash);
  const rc = await pub.waitForTransactionReceipt({ hash });
  if (rc.status !== "success" || !rc.contractAddress) throw new Error("deploy reverted");
  const address = rc.contractAddress;
  console.log("FlopxOracle:", address, "gas:", rc.gasUsed.toString());
  if (ownerArg) {
    const t = await wallet.writeContract({ address, abi: [...ORACLE_ABI, { type: "function", name: "transferOwnership", inputs: [{ name: "owner_", type: "address" }], outputs: [], stateMutability: "nonpayable" }], functionName: "transferOwnership", args: [ownerArg] });
    await pub.waitForTransactionReceipt({ hash: t });
    console.log("owner ->", ownerArg);
  }
  // Secrets go to Cloudflare over stdin; nothing is echoed.
  const put = (name, value) => {
    const r = spawnSync("npx", ["wrangler", "secret", "put", name], { input: value, stdio: ["pipe", "ignore", "pipe"], shell: true });
    if (r.status !== 0) throw new Error(`wrangler secret put ${name} failed: ${String(r.stderr).slice(-300)}`);
    console.log("secret set:", name);
  };
  put("ORACLE_ADDRESS", address);
  put("ORACLE_KEY", key);
  console.log("done. First push within 5 minutes: https://flopx.xyz/v1/oracle");
} else {
  console.log("usage: node scripts/setup-oracle.js init | status | deploy [0xOWNER]");
}
