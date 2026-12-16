// Push the index on-chain to FlopxOracle on Robinhood Chain (contracts/FlopxOracle.sol).
// Off unless both secrets are set: ORACLE_ADDRESS (the deployed contract) and ORACLE_KEY (the updater's private key).
// Pushes when a price moves by DEVIATION or more, a new GPU appears, or HEARTBEAT has passed since the last push.
import { createPublicClient, custom, defineChain, encodeFunctionData, parseAbi, stringToHex, hexToString } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { RPC, rpc } from "./swaps.js";
import { onOracle } from "./gpus.js";

// The public RPC rate-limits Cloudflare egress; send one call at a time with backoff (swaps.rpc).
const transport = custom({
  async request({ method, params }) {
    const r = await rpc(fetch, { jsonrpc: "2.0", id: 1, method, params }, 6);
    if (r.error) throw Object.assign(new Error(r.error.message), { code: r.error.code, data: r.error.data });
    return r.result;
  },
});

export const DEVIATION = 0.02; // 2% (was 1% until v0.19; 2% halves the gas and stays fresh for GPU rental prices)
export const HEARTBEAT = 3600; // seconds
const GAS_LIMIT = 2_500_000n; // a full push of 16 GPUs into empty slots measured 1.22M
const FIX_GAS_LIMIT = 6_000_000n; // the first v2 push writes about seven new slots per id: ~160k gas each
export const UNKNOWN = 0xffffffff; // `available` when a source does not report it

export const robinhood = defineChain({
  id: 4663, name: "Robinhood Chain", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: [RPC] } },
});

export const ORACLE_ABI = parseAbi([
  "struct Price { uint64 price; uint64 min; uint64 max; uint32 updatedAt; uint16 providers; uint32 available; }",
  "function push(bytes32[] ids, Price[] prices)",
  "function getPrice(bytes32 gpu) view returns (uint64 price, uint32 updatedAt)",
  "function getRecord(bytes32 gpu) view returns (Price)",
  "function getAll() view returns (bytes32[] ids, Price[] prices)",
  "function updater() view returns (address)",
  "function owner() view returns (address)",
  "function setUpdater(address updater)",
  "event PriceUpdated(bytes32 indexed gpu, uint64 price, uint32 updatedAt)",
]);

/** "H100_SXM" -> left-aligned bytes32, same as Solidity bytes32("H100_SXM"). */
export const gpuId = (id) => stringToHex(id, { size: 32 });
export const gpuName = (b) => hexToString(b, { size: 32 }).replace(/\0+$/, "");
const e6 = (x) => BigInt(Math.round(x * 1e6));

/** Index rows of one run -> contract Price structs. GPUs the catalog marks oracle: false are left out. */
export function toPrices(rows, atMs) {
  const updatedAt = Math.floor(atMs / 1000);
  return rows.filter((r) => r.index > 0 && onOracle(r.gpu)).map((r) => ({
    gpu: r.gpu,
    id: gpuId(r.gpu),
    price: { price: e6(r.index), min: e6(r.min ?? r.index), max: e6(r.max ?? r.index), updatedAt, providers: Math.min(r.providers ?? 0, 65535), available: r.available == null ? UNKNOWN : Math.min(r.available, UNKNOWN - 1) },
  }));
}

/**
 * Which entries to push, given what is on-chain now.
 * @param {{id:string, price:{price:bigint, updatedAt:number}}[]} next
 * @param {Map<string, {price:bigint, updatedAt:number}>} onchain  keyed by bytes32 id
 */
export function toPush(next, onchain) {
  return next.filter(({ id, price: p }) => {
    const cur = onchain.get(id);
    if (!cur) return true;
    if (p.updatedAt <= cur.updatedAt) return false;
    if (p.updatedAt - cur.updatedAt >= HEARTBEAT) return true;
    return Math.abs(Number(p.price - cur.price)) / Number(cur.price) >= DEVIATION;
  });
}

/**
 * Push a run if anything changed enough. Returns the tx hash, or null when there was nothing to do or the oracle is off.
 * @param {{ORACLE_ADDRESS?: string, ORACLE_KEY?: string}} env
 * @param {{at:number, rows:any[]}} run
 * @param {string} [anchor]  hex (no 0x) appended after the push() arguments, see proof.js
 */
/** Gas wallet of the oracle: address and balance in ETH. @param {{ORACLE_KEY?: string}} env */
export async function oracleGas(env) {
  if (!env.ORACLE_KEY) return null;
  const key = env.ORACLE_KEY.startsWith("0x") ? env.ORACLE_KEY : "0x" + env.ORACLE_KEY;
  const address = privateKeyToAccount(/** @type {`0x${string}`} */ (key)).address;
  const r = await rpc(fetch, { jsonrpc: "2.0", id: 1, method: "eth_getBalance", params: [address, "latest"] }, 3);
  return { address, eth: Number(BigInt(r.result)) / 1e18 };
}

/**
 * Burn rate from hourly balance samples. A top-up (balance went up) restarts the window.
 * @param {Array<{at:number, eth:number}>} samples oldest first @returns {{perDay:number|null, daysLeft:number|null}}
 */
export function gasRunway(samples) {
  let s = samples;
  for (let i = 1; i < s.length; i++) if (s[i].eth > s[i - 1].eth) s = s.slice(i), i = 0;
  const a = s[0], b = s.at(-1);
  if (!a || !b || b.at - a.at < 3 * 3_600_000 || a.eth <= b.eth) return { perDay: null, daysLeft: null };
  const perDay = ((a.eth - b.eth) / (b.at - a.at)) * 86_400_000;
  return { perDay: Math.round(perDay * 1e7) / 1e7, daysLeft: Math.round((b.eth / perDay) * 10) / 10 };
}

/** Sign and send one push(). Returns the hash and the nonce it used. */
async function send(env, pub, address, items, { gas = GAS_LIMIT, anchor = "", nonce = null } = {}) {
  const key = env.ORACLE_KEY.startsWith("0x") ? env.ORACLE_KEY : "0x" + env.ORACLE_KEY;
  // Few RPC calls on purpose (Worker subrequest limit): nonce + gas price, sign locally, send. No estimateGas.
  const account = privateKeyToAccount(/** @type {`0x${string}`} */ (key));
  const [n, gasPrice] = await Promise.all([nonce ?? pub.getTransactionCount({ address: account.address, blockTag: "pending" }), pub.getGasPrice()]);
  const data = /** @type {`0x${string}`} */ (encodeFunctionData({ abi: ORACLE_ABI, functionName: "push", args: [items.map((x) => x.id), items.map((x) => x.price)] }) + anchor);
  const tx = await account.signTransaction({ type: "eip1559", chainId: robinhood.id, to: address, data, nonce: n, gas, maxFeePerGas: gasPrice * 2n, maxPriorityFeePerGas: 0n });
  return { tx: await pub.request({ method: "eth_sendRawTransaction", params: [tx] }), nonce: n };
}

/** Ids with no record yet in the hour of this run: the next push gives each its fixing. Same shape as toPush. */
export function toFix(next, onchain) {
  const hour = (t) => Math.floor(t / HEARTBEAT);
  return next.filter(({ id, price: p }) => hour(p.updatedAt) > hour(onchain.get(id)?.updatedAt ?? 0));
}

/**
 * Hourly fixings on FlopxOracleV2 (contracts/FlopxOracleV2.sol): every id once an hour, with the first run of that hour.
 * v1 keeps following moves of 2%; v2 is the record to settle against. Off unless ORACLE_V2_ADDRESS is set.
 * The chain is read before every push, so a transaction that never landed is sent again five minutes later.
 * @param {{ORACLE_V2_ADDRESS?: string, ORACLE_KEY?: string}} env @param {{at:number, rows:any[]}} run
 * @param {number|null} [nonce]  the nonce to use when v1 has just sent one (the RPC may not count it yet)
 * @returns {Promise<{done:boolean, tx:string|null}>} done: every id already has its fixing for this hour
 */
export async function pushFixings(env, run, nonce = null) {
  const address = /** @type {`0x${string}`} */ (env.ORACLE_V2_ADDRESS);
  const pub = createPublicClient({ chain: robinhood, transport });
  const [ids, prices] = await pub.readContract({ address, abi: ORACLE_ABI, functionName: "getAll" });
  const due = toFix(toPrices(run.rows, run.at), new Map(ids.map((id, i) => [id, prices[i]])));
  if (!due.length) return { done: true, tx: null };
  return { done: false, tx: (await send(env, pub, address, due, { gas: FIX_GAS_LIMIT, nonce })).tx };
}

/** @param {{nonce?: number}} [used]  filled with the nonce of the transaction, when one was sent */
export async function pushOracle(env, run, anchor = "", used = {}) {
  if (!env.ORACLE_ADDRESS || !env.ORACLE_KEY) return null;
  const address = /** @type {`0x${string}`} */ (env.ORACLE_ADDRESS);
  const pub = createPublicClient({ chain: robinhood, transport });
  const [ids, prices] = await pub.readContract({ address, abi: ORACLE_ABI, functionName: "getAll" });
  const onchain = new Map(ids.map((id, i) => [id, prices[i]]));
  const due = toPush(toPrices(run.rows, run.at), onchain);
  if (!due.length) return null;
  // Heartbeat or a big move: refresh every GPU at once, so the whole board shares one timestamp.
  const all = toPrices(run.rows, run.at).filter((x) => (onchain.get(x.id)?.updatedAt ?? 0) < x.price.updatedAt);
  const r = await send(env, pub, address, all, { anchor });
  used.nonce = r.nonce;
  return r.tx;
}
