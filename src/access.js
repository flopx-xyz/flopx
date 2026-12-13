// Wallet sign-in and API keys. A wallet signs a plain-text message (no transaction, no gas);
// the Worker checks the signature, reads the wallet's $XFLOP balance on Robinhood Chain and issues an API key.
// Holders of HOLDER_MIN or more get the holder tier. The key is shown once; only its SHA-256 is stored.
import { recoverMessageAddress, getAddress } from "viem";
import { rpc } from "./swaps.js";
import { XFLOP } from "./token.js";

export const HOLDER_MIN = 1_000_000; // XFLOP (0.1% of max supply): the "holder" tier
/** Holder tiers by $XFLOP balance, highest first. Holding is enough: no staking, no lock, nothing to claim. */
export const TIERS = [
  { id: "pro", min: 5_000_000 },      // 0.5% of max supply
  { id: "holder", min: HOLDER_MIN },  // 0.1%
  { id: "supporter", min: 100_000 },  // 0.01%
];
/**
 * Partner tokens on Robinhood Chain: a wallet holding `min` of one gets `tier` here, as if it held that much XFLOP.
 * A partner is active only once `token` is set to its contract address; until then nothing is read and nothing changes.
 * The higher of the two tiers counts; they do not add up.
 */
// PAPA: the address on paparazzi.fun; read on-chain 2026-12-13: symbol PAPA, 18 decimals, total supply 1,000,000,000, so min is 0.1%.
export const PARTNERS = [
  { id: "paparazzi", name: "Paparazzi", symbol: "PAPA", token: "0x8adB88F79c991d572D82144aE6CA8516df2420FC", min: 1_000_000, tier: "holder", url: "https://paparazzi.fun" },
];
const RANK = ["free", "supporter", "holder", "pro"];
/** The higher of two tiers. */
export const betterTier = (a, b) => (RANK.indexOf(b) > RANK.indexOf(a) ? b : a);
/** Requests per minute. Must match the [[ratelimits]] bindings in wrangler.toml. */
export const LIMITS = { anon: 60, free: 120, supporter: 300, holder: 600, pro: 1200 };
const NONCE_TTL = 10 * 60_000;
const RECHECK = 6 * 3_600_000; // re-read the balance of a key at most every 6 hours
const RETRY = 5 * 60_000; // when the RPC fails at sign-in, try the balance again after 5 minutes
const UNKNOWN = -1; // stored balance while it could not be read yet

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
export const sha256 = async (s) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
const randomHex = (n) => hex(crypto.getRandomValues(new Uint8Array(n)));

/** The exact text the wallet signs. */
export function signInMessage(address, nonce, issuedAt) {
  return [
    "Sign in to FLOPX",
    "",
    "This signature proves you own this wallet. It is not a transaction and costs no gas.",
    "",
    `Address: ${address}`,
    `Nonce: ${nonce}`,
    `Issued: ${issuedAt}`,
    "URI: https://flopx.xyz",
  ].join("\n");
}

/** @returns {{address:string, nonce:string, issued:string} | null} */
export function parseMessage(msg) {
  const get = (k) => (String(msg).match(new RegExp(`^${k}: (.+)$`, "m")) || [])[1];
  const address = get("Address"), nonce = get("Nonce"), issued = get("Issued");
  if (!address || !nonce || !issued || !String(msg).startsWith("Sign in to FLOPX\n")) return null;
  return { address, nonce, issued };
}

export const tierFor = (balance) => TIERS.find((t) => balance >= t.min)?.id ?? "free";

/** The next tier up for a balance, or null at the top. */
export function nextTier(balance) {
  const up = [...TIERS].reverse().find((t) => !(balance >= t.min));
  return up ? { tier: up.id, min: up.min, need: Math.max(0, up.min - (balance > 0 ? balance : 0)) } : null;
}

/** $XFLOP balance of an address, in token units. @param {typeof fetch} fetchFn */
export async function balanceOf(fetchFn, address, tries = 3) {
  const data = "0x70a08231" + address.toLowerCase().replace(/^0x/, "").padStart(64, "0");
  const r = await rpc(fetchFn, { jsonrpc: "2.0", id: 1, method: "eth_call", params: [{ to: XFLOP.token, data }, "latest"] }, tries);
  if (!r.result) throw new Error("balance read failed");
  return Number(BigInt(r.result) / 10n ** 12n) / 1e6;
}

/** Balance of any ERC-20 token, in token units; decimals are read from the token contract. @param {typeof fetch} fetchFn */
export async function tokenBalance(fetchFn, token, address, tries = 3) {
  const call = async (data) => {
    const r = await rpc(fetchFn, { jsonrpc: "2.0", id: 1, method: "eth_call", params: [{ to: token, data }, "latest"] }, tries);
    if (!r.result || r.result === "0x") throw new Error("token read failed");
    return BigInt(r.result);
  };
  const dec = Number(await call("0x313ce567"));
  if (!(dec >= 0 && dec <= 36)) throw new Error("token decimals out of range");
  const raw = await call("0x70a08231" + address.toLowerCase().replace(/^0x/, "").padStart(64, "0"));
  return dec > 6 ? Number(raw / 10n ** BigInt(dec - 6)) / 1e6 : Number(raw) / 10 ** dec;
}

/**
 * The tier a wallet gets from a partner token, or null. A partner is asked only when its tier is above `own`,
 * the tier the wallet already has from XFLOP. Throws when a balance could not be read, so the caller can keep what it knew.
 * @param {typeof fetch} fetchFn @returns {Promise<null | {partner:string, tier:string}>}
 */
export async function partnerTier(fetchFn, address, own, partners = PARTNERS, tries = 2) {
  let best = null;
  for (const p of partners) {
    if (!p.token || betterTier(best?.tier ?? own, p.tier) !== p.tier || (best?.tier ?? own) === p.tier) continue;
    if ((await tokenBalance(fetchFn, p.token, address, tries)) >= p.min) best = { partner: p.id, tier: p.tier };
  }
  return best;
}

/** Step 1: a one-time message for this address. @param {D1Database} db */
export async function createNonce(db, rawAddress) {
  const address = getAddress(rawAddress); // throws on a malformed address
  const nonce = randomHex(16), now = Date.now();
  await db.batch([
    db.prepare("DELETE FROM auth_nonces WHERE created < ?").bind(now - NONCE_TTL),
    db.prepare("INSERT INTO auth_nonces (nonce, address, created) VALUES (?, ?, ?)").bind(nonce, address, now),
  ]);
  return { address, nonce, message: signInMessage(address, nonce, new Date(now).toISOString()) };
}

/**
 * Step 2: check the signature, read the balance, issue a new key (replacing the wallet's old one).
 * @param {D1Database} db @param {typeof fetch} fetchFn
 */
export async function verifyAndIssue(db, fetchFn, message, signature, partners = PARTNERS) {
  const m = parseMessage(message);
  if (!m) return { status: 400, error: "bad message" };
  const row = await db.prepare("SELECT address, created FROM auth_nonces WHERE nonce = ?").bind(m.nonce).first();
  if (!row || row.address !== m.address || Date.now() - Number(row.created) > NONCE_TTL) return { status: 401, error: "nonce expired or unknown, sign in again" };
  let signer;
  try { signer = await recoverMessageAddress({ message, signature }); } catch { return { status: 401, error: "bad signature" }; }
  if (signer !== m.address) return { status: 401, error: "signature does not match the address" };
  await db.prepare("DELETE FROM auth_nonces WHERE nonce = ?").bind(m.nonce).run(); // one use only
  // The public RPC is flaky from Cloudflare: if the balance cannot be read now, issue a key anyway and retry soon.
  let balance = UNKNOWN, checked = Date.now();
  try { balance = await balanceOf(fetchFn, signer); } catch { checked = Date.now() - RECHECK + RETRY; }
  const own = balance === UNKNOWN ? "free" : tierFor(balance);
  // A partner token can raise the tier. If it cannot be read now, the key is issued without it and the balance is re-read soon.
  let via = null;
  try { via = await partnerTier(fetchFn, signer, own, partners); } catch { checked = Date.now() - RECHECK + RETRY; }
  const key = "fx_" + randomHex(24), now = Date.now(), tier = via ? via.tier : own;
  await db.prepare(
    "INSERT INTO api_keys (hash, address, tier, balance, checked, created) VALUES (?, ?, ?, ?, ?, ?) " +
    "ON CONFLICT(address) DO UPDATE SET hash = excluded.hash, tier = excluded.tier, balance = excluded.balance, checked = excluded.checked, created = excluded.created",
  ).bind(await sha256(key), signer, tier, balance, checked, now).run();
  return { status: 200, key, account: { address: signer, tier, balance: balance === UNKNOWN ? null : balance, checkedAt: balance === UNKNOWN ? null : now, limitPerMinute: LIMITS[tier], holderMin: HOLDER_MIN, ...(via ? { partner: via.partner } : {}) } };
}

/** API key from the request: x-api-key, Authorization: Bearer, or ?key=. */
export function keyFrom(request, url) {
  const auth = request.headers.get("authorization") || "";
  return request.headers.get("x-api-key") || (auth.startsWith("Bearer ") ? auth.slice(7) : "") || url.searchParams.get("key") || "";
}

/**
 * Look a key up; re-read the balance when the last check is old (keeps the old tier if the RPC fails).
 * @param {D1Database} db @param {typeof fetch} fetchFn
 * @returns {Promise<null | {address:string, tier:string, balance:number|null, checkedAt:number|null}>}
 */
export async function accountFor(db, fetchFn, key, partners = PARTNERS) {
  if (!key.startsWith("fx_")) return null;
  const row = await db.prepare("SELECT address, tier, balance, checked FROM api_keys WHERE hash = ?").bind(await sha256(key)).first();
  if (!row) return null;
  const acc = { address: String(row.address), tier: String(row.tier), balance: Number(row.balance), checkedAt: Number(row.checked) };
  if (Date.now() - acc.checkedAt > RECHECK) {
    const prev = acc.checkedAt;
    try {
      const balance = await balanceOf(fetchFn, acc.address, 2); // short: this runs inside an API request
      const via = await partnerTier(fetchFn, acc.address, tierFor(balance), partners); // a failed read throws: the last known tier stays
      acc.balance = balance;
      acc.tier = via ? via.tier : tierFor(balance);
      if (via) acc.partner = via.partner;
      acc.checkedAt = Date.now();
      await db.prepare("UPDATE api_keys SET tier = ?, balance = ?, checked = ? WHERE address = ?").bind(acc.tier, acc.balance, acc.checkedAt, acc.address).run();
    } catch {
      // keep the last known tier; push the next try back so a dead RPC does not slow every request
      acc.checkedAt = prev;
      await db.prepare("UPDATE api_keys SET checked = ? WHERE address = ?").bind(Date.now() - RECHECK + RETRY, acc.address).run().catch(() => {});
    }
  }
  if (acc.balance === UNKNOWN) return { ...acc, balance: null, checkedAt: null };
  return acc;
}
