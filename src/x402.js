// x402-style payments for FLOPX AI questions beyond the free daily limit.
//
// Flow (HTTP 402, x402 v2 body shape, settlement by on-chain transfer receipt):
//   1. POST /v1/ask over the daily limit and without payment -> 402 with a PAYMENT-REQUIRED header
//      and the same JSON body: price, network eip155:4663 (Robinhood Chain), assets USDG and ETH, payTo.
//   2. The agent sends USDG or ETH to payTo from its own wallet (any amount >= the price; the rest is credit).
//   3. The agent retries with a PAYMENT-SIGNATURE (or X-PAYMENT) header: base64 JSON
//      {"txHash": "0x...", "signature": personal_sign("FLOPX payment <txHash>")} signed by the paying wallet.
//      The signature stops anyone else from spending a transfer they saw on the explorer.
//   4. The Worker reads the transfer on-chain, credits its USD value to the payer once, and charges the price
//      per answer from that balance. The same header keeps working until the balance runs out.
//
// The standard x402 "exact" scheme is offered too when a relayer key is set (x402exact.js): USDG on Robinhood Chain
// supports EIP-3009 transferWithAuthorization (EIP-712 domain "Global Dollar", version "1"), so an agent signs once,
// gas-free, and the relayer submits the transfer. The "flopx-transfer" scheme above needs no relayer at all.
// Money goes straight to payTo either way; the Worker holds no key for it.
//
// Pay in $XFLOP, and it burns: the same flopx-transfer scheme accepts XFLOP sent to the dead address 0x…dEaD.
// The tokens are gone the moment the transfer is mined; FLOPX never holds them. The burn is valued in USD at the
// lower of the last swap price and the median swap price of the past hour (our own Uniswap v4 swap log), so a
// short pump of the pool does not buy more answers. Only burns made after BURN_SINCE count.
import { recoverMessageAddress, getAddress } from "viem";
import { rpc } from "./swaps.js";

export const CHAIN_ID = 4663;
export const NETWORK = "eip155:4663";
export const USDG = "0x5fc5360d0400a0fd4f2af552add042d716f1d168"; // Global Dollar, 6 decimals
export const ETH = "0x0000000000000000000000000000000000000000";
export const PAY_TO = "0x363f561a75cde69e15306792c217a9c443c1cafe";
export const XFLOP_TOKEN = "0x82b9519671c05e39f12b67197a6a4f14ead3116d"; // 18 decimals
export const DEAD = "0x000000000000000000000000000000000000dead";
/** Burns before this time (unix ms) are not payments: the launch burn and anything older than the feature. */
export const BURN_SINCE = Date.parse("2026-12-04T17:00:00Z");
/** Extra XFLOP asked in the quote so a small price move still covers one answer. */
const XFLOP_BUFFER = 1.05;
/** Paying by burning XFLOP is this much cheaper: a burn is credited at its USD value / (1 - XFLOP_DISCOUNT). */
export const XFLOP_DISCOUNT = 0.25;
export const PRICE_MICRO = 20_000; // $0.02 per answer, in micro-USD
export const MAX_TX_AGE = 7 * 86_400_000; // transfers older than this are not accepted
const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const SCHEME = "flopx-transfer";

const pad = (a) => "0x" + a.toLowerCase().replace(/^0x/, "").padStart(64, "0");
const b64 = (o) => btoa(JSON.stringify(o));
export const usd = (micro) => Math.round(micro) / 1e6;

/** The text the paying wallet signs (EIP-191 personal_sign). */
export const paymentMessage = (txHash) => `FLOPX payment ${String(txHash).toLowerCase()}`;

/**
 * 402 body (x402 v2 shape). ETH is offered only when the ETH price is known.
 * @param {string} resourceUrl @param {number|null} ethUsd @param {{payTo?:string, error?:string, balanceMicro?:number, exact?:boolean, xflopUsd?:number|null}} [o]
 */
export function paymentRequired(resourceUrl, ethUsd, o = {}) {
  const payTo = getAddress(o.payTo || PAY_TO), price = o.priceMicro ?? PRICE_MICRO;
  const accepts = [];
  // Standard clients take the first entry they support, so "exact" goes first when it is on.
  if (o.exact) accepts.push({
    scheme: "exact", network: NETWORK, amount: String(price), asset: getAddress(USDG), payTo, maxTimeoutSeconds: 600,
    extra: { name: "Global Dollar", version: "1", decimals: 6, priceUsd: usd(price) },
  });
  accepts.push({
    scheme: SCHEME, network: NETWORK, amount: String(price), asset: getAddress(USDG), payTo, maxTimeoutSeconds: 600,
    extra: { name: "USDG", decimals: 6, priceUsd: usd(price) },
  });
  if (ethUsd > 0) {
    const wei = BigInt(Math.ceil((price / 1e6 / ethUsd) * 1e18 * 1.02)); // +2% so a small ETH move still covers one answer
    accepts.push({ scheme: SCHEME, network: NETWORK, amount: wei.toString(), asset: ETH, payTo, maxTimeoutSeconds: 600,
      extra: { name: "ETH", decimals: 18, priceUsd: usd(price), ethUsd: Math.round(ethUsd * 100) / 100 } });
  }
  if (o.xflopUsd > 0) {
    const units = BigInt(Math.ceil(((price * (1 - XFLOP_DISCOUNT)) / 1e6 / o.xflopUsd) * XFLOP_BUFFER)) * 10n ** 18n;
    accepts.push({ scheme: SCHEME, network: NETWORK, amount: units.toString(), asset: getAddress(XFLOP_TOKEN), payTo: getAddress(DEAD), maxTimeoutSeconds: 600,
      extra: { name: "XFLOP", decimals: 18, burn: true, priceUsd: usd(price * (1 - XFLOP_DISCOUNT)), discount: XFLOP_DISCOUNT, xflopUsd: o.xflopUsd } });
  }
  return {
    x402Version: 2,
    error: o.error || "payment required",
    resource: { url: resourceUrl, description: o.description || "One FLOPX AI answer beyond the free daily limit", mimeType: "application/json" },
    accepts,
    ...(o.balanceMicro != null ? { balanceUsd: usd(o.balanceMicro) } : {}),
    howToPay: (o.exact ? `Standard x402: scheme "exact" (EIP-3009 transferWithAuthorization of USDG, EIP-712 domain "Global Dollar" version "1", chain ${CHAIN_ID}), no gas for you. Or: ` : "") + `Send USDG or ETH on Robinhood Chain (chain id ${CHAIN_ID}) to ${payTo}. Any amount above the price stays as credit. `
      + (o.xflopUsd > 0 ? `Or send XFLOP to the dead address ${getAddress(DEAD)}: it burns, and its USD value plus ${Math.round((1 / (1 - XFLOP_DISCOUNT) - 1) * 100)}% becomes your credit (${XFLOP_DISCOUNT * 100}% off every price). ` : "")
      + `Then retry with header PAYMENT-SIGNATURE: base64 of {"txHash":"0x...","signature":"<personal_sign of 'FLOPX payment <txHash>' by the paying wallet>"}. `
      + `Docs: https://flopx.xyz/docs#x402`,
  };
}

/** 402 Response with the PAYMENT-REQUIRED header. */
export function paymentRequiredResponse(body, headers = {}) {
  return new Response(JSON.stringify(body), {
    status: 402,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "payment-required": b64(body), ...headers },
  });
}

/** Read the payment header: base64 JSON or raw JSON, {txHash, signature} or {payload:{txHash, signature}}. */
export function parsePayment(value) {
  if (!value) return null;
  let o = null;
  const s = String(value).trim();
  try { o = JSON.parse(s.startsWith("{") ? s : atob(s)); } catch { return null; }
  const p = o?.payload && typeof o.payload === "object" ? o.payload : o;
  if (p?.authorization && typeof p.authorization === "object") {
    const a = p.authorization, signature = String(p.signature ?? "");
    const addr = /^0x[0-9a-fA-F]{40}$/, int = /^[0-9]{1,78}$/;
    if (!addr.test(a.from) || !addr.test(a.to) || ![a.value, a.validAfter, a.validBefore].every((x) => int.test(String(x)))
      || !/^0x[0-9a-fA-F]{64}$/.test(a.nonce) || !/^0x[0-9a-fA-F]{130}$/.test(signature)) return null;
    return { kind: "exact", signature, authorization: { from: a.from.toLowerCase(), to: a.to.toLowerCase(), value: String(a.value), validAfter: String(a.validAfter), validBefore: String(a.validBefore), nonce: a.nonce.toLowerCase() } };
  }
  const txHash = String(p?.txHash ?? p?.transaction ?? "").toLowerCase(), signature = String(p?.signature ?? "");
  if (!/^0x[0-9a-f]{64}$/.test(txHash) || !/^0x[0-9a-fA-F]{130}$/.test(signature)) return null;
  return { kind: "transfer", txHash, signature };
}

/**
 * Read a transfer to payTo from the chain.
 * USDG or ETH to payTo, or XFLOP to the dead address (a burn).
 * @returns {Promise<{payer:string, asset:"USDG"|"ETH"|"XFLOP", amount:bigint, block:number, ts:number}>}
 */
export async function readTransfer(fetchFn, txHash, payTo = PAY_TO) {
  const call = async (method, params) => {
    const r = await rpc(fetchFn, { jsonrpc: "2.0", id: 1, method, params }, 4);
    if (r.error) throw new Error(`${method}: ${r.error.message}`);
    return r.result;
  };
  const receipt = await call("eth_getTransactionReceipt", [txHash]);
  if (!receipt) throw new PaymentError("transaction not found or not mined yet, retry in a few seconds");
  if (receipt.status !== "0x1") throw new PaymentError("transaction failed on-chain");
  const to = pad(payTo);
  let asset = null, amount = 0n, payer = null;
  for (const l of receipt.logs ?? []) {
    if (l.address?.toLowerCase() === USDG && l.topics?.[0] === TRANSFER && l.topics[2]?.toLowerCase() === to) {
      amount += BigInt(l.data);
      payer = "0x" + l.topics[1].slice(26).toLowerCase();
      asset = "USDG";
    }
  }
  if (!asset) {
    const dead = pad(DEAD);
    for (const l of receipt.logs ?? []) {
      if (l.address?.toLowerCase() === XFLOP_TOKEN && l.topics?.[0] === TRANSFER && l.topics[2]?.toLowerCase() === dead) {
        const from = "0x" + l.topics[1].slice(26).toLowerCase();
        if (payer && payer !== from) continue; // one payer per payment
        amount += BigInt(l.data); payer = from; asset = "XFLOP";
      }
    }
  }
  if (!asset) {
    const tx = await call("eth_getTransactionByHash", [txHash]);
    if (tx?.to?.toLowerCase() === payTo.toLowerCase() && BigInt(tx.value ?? "0x0") > 0n) {
      asset = "ETH"; amount = BigInt(tx.value); payer = tx.from.toLowerCase();
    }
  }
  if (!asset || amount <= 0n) throw new PaymentError(`no USDG or ETH transfer to ${payTo} and no XFLOP burn to ${DEAD} in this transaction`);
  const block = parseInt(receipt.blockNumber, 16);
  const b = await call("eth_getBlockByNumber", [receipt.blockNumber, false]);
  return { payer, asset, amount, block, ts: parseInt(b.timestamp, 16) * 1000 };
}

export class PaymentError extends Error {}

/**
 * Charge one answer. Credits a new transfer once, then takes PRICE_MICRO from the payer's balance.
 * @param {D1Database} db @param {typeof fetch} fetchFn @param {{txHash:string, signature:string}} pay
 * @param {() => Promise<number|null>} ethUsdFn  current ETH price, read only for a new ETH transfer
 * @param {{now?:number, payTo?:string, xflopUsdFn?:() => Promise<number|null>}} [o]  xflopUsdFn: conservative XFLOP price, read only for a new burn
 * @returns {Promise<{payer:string, balanceMicro:number, credited:number}>}  throws PaymentError (with .balanceMicro) when it cannot charge
 */
export async function charge(db, fetchFn, pay, ethUsdFn, { now = Date.now(), payTo = PAY_TO, xflopUsdFn = async () => null, price = PRICE_MICRO } = {}) {
  let signer;
  try { signer = (await recoverMessageAddress({ message: paymentMessage(pay.txHash), signature: pay.signature })).toLowerCase(); }
  catch { throw new PaymentError("bad signature"); }
  let credited = 0;
  const seen = await db.prepare("SELECT payer FROM x402_payments WHERE tx = ?").bind(pay.txHash).first();
  if (seen) {
    if (seen.payer !== signer) throw new PaymentError("this transfer was paid by another wallet");
  } else {
    const t = await readTransfer(fetchFn, pay.txHash, payTo);
    if (t.payer !== signer) throw new PaymentError("the signature is not from the wallet that paid");
    if (now - t.ts > MAX_TX_AGE) throw new PaymentError("transfer is older than 7 days");
    let micro;
    if (t.asset === "USDG") micro = Number(t.amount); // 6 decimals = micro-USD
    else if (t.asset === "XFLOP") {
      if (t.ts < BURN_SINCE) throw new PaymentError("this burn was made before XFLOP payments started; burn again");
      const px = await xflopUsdFn();
      if (!(px > 0)) throw new PaymentError("XFLOP price unavailable, retry in a minute");
      micro = Math.floor((Number(t.amount / 10n ** 12n) / 1e6 * px * 1e6) / (1 - XFLOP_DISCOUNT)); // burn bonus
    } else {
      const eth = await ethUsdFn();
      if (!(eth > 0)) throw new PaymentError("ETH price unavailable, retry in a minute");
      micro = Math.floor((Number(t.amount) / 1e18) * eth * 1e6);
    }
    // Credit once: the INSERT only succeeds for the first request that sees this transfer.
    const ins = await db.prepare("INSERT OR IGNORE INTO x402_payments (tx, payer, asset, amount, usd_micro, block, at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .bind(pay.txHash, signer, t.asset, t.amount.toString(), micro, t.block, now).run();
    if (ins.meta?.changes) {
      await db.prepare("INSERT INTO x402_balance (payer, usd_micro, spent_micro, updated) VALUES (?, ?, 0, ?) ON CONFLICT(payer) DO UPDATE SET usd_micro = usd_micro + excluded.usd_micro, updated = excluded.updated")
        .bind(signer, micro, now).run();
      credited = micro;
    }
  }
  return { ...(await spend(db, signer, now, price)), credited };
}

/** Credit a settled payment once (keyed by id), into the payer's balance. @returns {Promise<number>} micro-USD credited now */
export async function credit(db, { id, payer, asset, amount, micro, block, now }) {
  const ins = await db.prepare("INSERT OR IGNORE INTO x402_payments (tx, payer, asset, amount, usd_micro, block, at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(id, payer, asset, String(amount), micro, block, now).run();
  if (!ins.meta?.changes) return 0;
  await db.prepare("INSERT INTO x402_balance (payer, usd_micro, spent_micro, updated) VALUES (?, ?, 0, ?) ON CONFLICT(payer) DO UPDATE SET usd_micro = usd_micro + excluded.usd_micro, updated = excluded.updated")
    .bind(payer, micro, now).run();
  return micro;
}

/** Take one answer's price from a payer's balance. Throws PaymentError (with .balanceMicro) when too low. */
export async function spend(db, payer, now = Date.now(), price = PRICE_MICRO) {
  const row = await db.prepare("UPDATE x402_balance SET usd_micro = usd_micro - ?, spent_micro = spent_micro + ?, updated = ? WHERE payer = ? AND usd_micro >= ? RETURNING usd_micro")
    .bind(price, price, now, payer, price).first();
  if (!row) {
    const b = await db.prepare("SELECT usd_micro FROM x402_balance WHERE payer = ?").bind(payer).first();
    const e = new PaymentError(`balance too low: ${usd(Number(b?.usd_micro ?? 0))}, this request costs ${usd(price)}. Pay again.`);
    e.balanceMicro = Number(b?.usd_micro ?? 0);
    throw e;
  }
  return { payer, balanceMicro: Number(row.usd_micro) };
}

/** Give one answer back (the model failed after we charged). */
export async function refund(db, payer, now = Date.now(), price = PRICE_MICRO) {
  await db.prepare("UPDATE x402_balance SET usd_micro = usd_micro + ?, spent_micro = spent_micro - ?, updated = ? WHERE payer = ?")
    .bind(price, price, now, payer).run();
}

/** PAYMENT-RESPONSE header value. */
export const paymentResponse = (payer, txHash, balanceMicro) =>
  b64({ success: true, payer: getAddress(payer), transaction: txHash, network: NETWORK, balanceUsd: usd(balanceMicro) });

/**
 * Totals for XFLOP burned as payment, from x402_payments rows (asset XFLOP), newest first.
 * Amounts are summed as integers, so the total is exact. A burn is credited at its USD value / (1 - discount):
 * `creditUsd` is what the payer got to spend, `valueUsd` what the burned tokens were worth at that moment.
 * @param {Array<{tx: string, payer: string, amount: string, usd_micro: number, block: number, at: number}>} rows
 */
export function burnSummary(rows, recentN = 20) {
  const list = [...(rows ?? [])].sort((a, b) => Number(b.at) - Number(a.at));
  const xflop = (units) => Number(units / 10n ** 12n) / 1e6;
  const value = (micro) => usd(Number(micro) * (1 - XFLOP_DISCOUNT));
  let units = 0n, micro = 0;
  for (const r of list) { units += BigInt(r.amount); micro += Number(r.usd_micro); }
  return {
    burns: list.length, burnedXflop: xflop(units), valueUsd: value(micro), creditUsd: usd(micro),
    payers: new Set(list.map((r) => r.payer)).size,
    last: list.length ? new Date(Number(list[0].at)).toISOString() : null,
    recent: list.slice(0, recentN).map((r) => ({ tx: r.tx, payer: r.payer, xflop: xflop(BigInt(r.amount)), valueUsd: value(r.usd_micro), creditUsd: usd(r.usd_micro), block: r.block, at: new Date(Number(r.at)).toISOString() })),
  };
}
