// Standard x402 "exact" scheme on Robinhood Chain: EIP-3009 transferWithAuthorization of USDG.
//
// The agent signs an EIP-712 TransferWithAuthorization (from its wallet to payTo, value >= price) and sends it in the
// PAYMENT-SIGNATURE (or X-PAYMENT) header, as any x402 client does for the "exact" scheme. FLOPX checks the signature,
// submits the transfer from a relayer wallet that pays the gas (X402_RELAYER_KEY), waits for the receipt and credits
// the value to the payer's balance once. USDG's own nonce check makes an authorization usable only once on-chain.
// The relayer only pays gas: the USDG goes from the agent straight to payTo.
import { recoverTypedDataAddress, encodeFunctionData, parseAbi, parseSignature, getAddress, keccak256, toHex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { rpc } from "./swaps.js";
import { USDG, CHAIN_ID, PRICE_MICRO, PAY_TO, PaymentError, credit, spend } from "./x402.js";

export const USDG_DOMAIN = { name: "Global Dollar", version: "1", chainId: CHAIN_ID, verifyingContract: getAddress(USDG) };
export const AUTH_TYPES = {
  TransferWithAuthorization: [
    { name: "from", type: "address" }, { name: "to", type: "address" }, { name: "value", type: "uint256" },
    { name: "validAfter", type: "uint256" }, { name: "validBefore", type: "uint256" }, { name: "nonce", type: "bytes32" },
  ],
};
const USDG_ABI = parseAbi([
  "function transferWithAuthorization(address from, address to, uint256 value, uint256 validAfter, uint256 validBefore, bytes32 nonce, uint8 v, bytes32 r, bytes32 s)",
  "function authorizationState(address authorizer, bytes32 nonce) view returns (bool)",
]);
const GAS = 150_000n;
const TOPIC_AUTH_USED = keccak256(toHex("AuthorizationUsed(address,bytes32)"));
const TOPIC_TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const LOOKBACK_BLOCKS = 300_000n; // a few hours on Robinhood Chain
const pad = (x) => "0x" + x.toLowerCase().replace(/^0x/, "").padStart(64, "0");

/** Payment id stored in x402_payments.tx for an authorization (one per from + nonce). */
export const authId = (a) => `3009:${a.from.toLowerCase()}:${a.nonce.toLowerCase()}`;

/**
 * Check an "exact" payment without touching the chain.
 * @param {{authorization:any, signature:string}} pay @returns {Promise<string>} the payer address, lowercase
 */
export async function verifyExact(pay, { payTo = PAY_TO, now = Date.now(), price = PRICE_MICRO } = {}) {
  const a = pay.authorization, t = Math.floor(now / 1000);
  if (a.to.toLowerCase() !== payTo.toLowerCase()) throw new PaymentError(`authorization must pay ${payTo}`);
  if (BigInt(a.value) < BigInt(price)) throw new PaymentError(`authorization value is below the price (${price} base units of USDG)`);
  if (BigInt(a.validAfter) > BigInt(t)) throw new PaymentError("authorization is not valid yet");
  if (BigInt(a.validBefore) < BigInt(t + 30)) throw new PaymentError("authorization expired or expires within 30 seconds");
  let signer;
  try {
    signer = await recoverTypedDataAddress({
      domain: USDG_DOMAIN, types: AUTH_TYPES, primaryType: "TransferWithAuthorization", signature: /** @type {`0x${string}`} */ (pay.signature),
      message: { from: getAddress(a.from), to: getAddress(a.to), value: BigInt(a.value), validAfter: BigInt(a.validAfter), validBefore: BigInt(a.validBefore), nonce: a.nonce },
    });
  } catch { throw new PaymentError("bad authorization signature"); }
  if (signer.toLowerCase() !== a.from.toLowerCase()) throw new PaymentError("authorization is not signed by its from address");
  return signer.toLowerCase();
}

/**
 * Charge one answer with an "exact" payment: settle it on-chain once, credit it, then take the price.
 * @param {D1Database} db @param {typeof fetch} fetchFn
 * @param {{authorization:any, signature:string}} pay
 * @param {{relayerKey:string, payTo?:string, now?:number, price?:number}} o  price in USDG base units; the default is one answer
 * @returns {Promise<{payer:string, balanceMicro:number, credited:number, tx:string}>}
 */
export async function chargeExact(db, fetchFn, pay, { relayerKey, payTo = PAY_TO, now = Date.now(), price = PRICE_MICRO }) {
  const payer = await verifyExact(pay, { payTo, now, price });
  const a = pay.authorization, id = authId(a);
  const seen = await db.prepare("SELECT tx FROM x402_payments WHERE tx = ?").bind(id).first();
  let credited = 0, tx = id;
  if (!seen) {
    const s = await settle(fetchFn, pay, relayerKey);
    tx = s.tx;
    credited = await credit(db, { id, payer, asset: "USDG", amount: a.value, micro: Number(a.value), block: s.block, now });
  }
  return { ...(await spend(db, payer, now, price)), credited, tx };
}

const call = async (fetchFn, method, params) => {
  const r = await rpc(fetchFn, { jsonrpc: "2.0", id: 1, method, params }, 4);
  if (r.error) throw Object.assign(new Error(`${method}: ${r.error.message}`), { rpc: r.error });
  return r.result;
};

/** Submit transferWithAuthorization from the relayer and wait for it. Returns the tx hash and block. */
export async function settle(fetchFn, pay, relayerKey) {
  const a = pay.authorization;
  const { v, r, s, yParity } = parseSignature(/** @type {`0x${string}`} */ (pay.signature));
  const data = encodeFunctionData({ abi: USDG_ABI, functionName: "transferWithAuthorization",
    args: [getAddress(a.from), getAddress(a.to), BigInt(a.value), BigInt(a.validAfter), BigInt(a.validBefore), a.nonce, Number(v ?? 27n + BigInt(yParity)), r, s] });
  const usedBefore = async () => BigInt(await call(fetchFn, "eth_call", [{ to: USDG, data: encodeFunctionData({ abi: USDG_ABI, functionName: "authorizationState", args: [getAddress(a.from), a.nonce] }) }, "latest"])) !== 0n;
  if (await usedBefore()) {
    // Used already: maybe our own earlier settlement that did not confirm in time. Credit it only if the chain shows
    // this exact authorization moving at least the price from "from" to payTo.
    const found = await findSettlement(fetchFn, a);
    if (found) return found;
    throw new PaymentError("this authorization was already used on-chain for something else; sign a new one");
  }
  const key = relayerKey.startsWith("0x") ? relayerKey : "0x" + relayerKey;
  const account = privateKeyToAccount(/** @type {`0x${string}`} */ (key));
  let hash = null;
  for (let attempt = 0; attempt < 3 && !hash; attempt++) {
    const [nonceHex, gasHex] = await Promise.all([call(fetchFn, "eth_getTransactionCount", [account.address, "pending"]), call(fetchFn, "eth_gasPrice", [])]);
    const raw = await account.signTransaction({ type: "eip1559", chainId: CHAIN_ID, to: getAddress(USDG), data, nonce: Number(BigInt(nonceHex)), gas: GAS, maxFeePerGas: BigInt(gasHex) * 2n, maxPriorityFeePerGas: 0n });
    try { hash = await call(fetchFn, "eth_sendRawTransaction", [raw]); }
    catch (e) { if (!/nonce|already known|underpriced/i.test(e.message) || attempt === 2) throw e; } // another settlement took this nonce
  }
  for (let i = 0; i < 40; i++) {
    const rc = await call(fetchFn, "eth_getTransactionReceipt", [hash]);
    if (rc) {
      if (rc.status === "0x1") return { tx: hash, block: parseInt(rc.blockNumber, 16) };
      // reverted: if the authorization got used anyway (someone else submitted it), the USDG still reached payTo
      const found = await findSettlement(fetchFn, a);
      if (found) return found;
      throw new PaymentError("transferWithAuthorization reverted: check the USDG balance of the from address");
    }
    await new Promise((res) => setTimeout(res, 500));
  }
  throw new Error("settlement not mined after 20 seconds");
}

/** Find the transaction that used this authorization and check it paid payTo at least the signed value. */
export async function findSettlement(fetchFn, a) {
  const latest = BigInt(await call(fetchFn, "eth_blockNumber", []));
  const from = latest > LOOKBACK_BLOCKS ? latest - LOOKBACK_BLOCKS : 0n;
  const logs = await call(fetchFn, "eth_getLogs", [{ address: USDG, fromBlock: "0x" + from.toString(16), toBlock: "latest", topics: [TOPIC_AUTH_USED, pad(a.from), a.nonce.toLowerCase()] }]);
  const log = logs?.[0];
  if (!log) return null;
  const rc = await call(fetchFn, "eth_getTransactionReceipt", [log.transactionHash]);
  const paid = (rc?.logs ?? []).some((l) => l.address?.toLowerCase() === USDG && l.topics?.[0] === TOPIC_TRANSFER
    && l.topics[1]?.toLowerCase() === pad(a.from) && l.topics[2]?.toLowerCase() === pad(a.to) && BigInt(l.data) >= BigInt(a.value));
  return rc?.status === "0x1" && paid ? { tx: log.transactionHash, block: parseInt(rc.blockNumber, 16) } : null;
}
