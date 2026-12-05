// $XFLOP market data for the token page: pair stats from DexScreener, then GeckoTerminal, then our own swap log
// priced with the on-chain ETH/USDG pool (ownStats), then the last good copy.
import { ethUsdOnChain } from "./swaps.js";

// Proxied and edge-cached for 60 s so visitors never hit the upstream rate limits.

export const XFLOP = {
  token: "0x82b9519671c05e39f12b67197a6a4f14ead3116d",
  pair: "0xe03e5d6616b7533662d3337654664229bb3e50b598c0ef116dc40dbace8945da",
  network: "robinhood",
};

/** timeframe -> GeckoTerminal [timeframe, aggregate] */
export const TF = { "5m": ["minute", 5], "15m": ["minute", 15], "1h": ["hour", 1], "4h": ["hour", 4], "1d": ["day", 1] };

const UA = { accept: "application/json", "user-agent": "flopx-index/0.5 (+https://flopx.xyz)" };
const cached = { cf: { cacheTtl: 60, cacheEverything: true } };

/** GeckoTerminal ohlcv_list ([sec, o, h, l, c, vol], newest first) -> [[ms, o, h, l, c, vol]] oldest first */
export function parseOhlcv(json) {
  const list = json?.data?.attributes?.ohlcv_list;
  if (!Array.isArray(list)) return [];
  return list
    .filter((r) => Array.isArray(r) && r.length >= 6 && r.every(Number.isFinite))
    .map(([t, o, h, l, c, v]) => [t * 1000, o, h, l, c, v])
    .sort((a, b) => a[0] - b[0]);
}

/** DexScreener pair -> compact stats */
export function parseStats(json) {
  const p = json?.pairs?.[0] ?? json?.pair;
  if (!p) return null;
  const num = (x) => (x == null || x === "" ? null : Number(x));
  return {
    priceUsd: num(p.priceUsd), priceNative: num(p.priceNative),
    marketCap: num(p.marketCap ?? p.fdv), fdv: num(p.fdv),
    liquidityUsd: num(p.liquidity?.usd),
    volume24h: num(p.volume?.h24),
    change: { m5: num(p.priceChange?.m5), h1: num(p.priceChange?.h1), h6: num(p.priceChange?.h6), h24: num(p.priceChange?.h24) },
    txns24h: { buys: num(p.txns?.h24?.buys), sells: num(p.txns?.h24?.sells) },
    pairCreatedAt: num(p.pairCreatedAt),
    url: p.url ?? `https://dexscreener.com/${XFLOP.network}/${XFLOP.pair}`,
  };
}

/** @param {string} tf @param {typeof fetch} fetchFn */
export async function tokenOhlcv(tf, fetchFn) {
  const [frame, agg] = TF[tf];
  const u = `https://api.geckoterminal.com/api/v2/networks/${XFLOP.network}/pools/${XFLOP.pair}/ohlcv/${frame}?aggregate=${agg}&limit=300&currency=usd`;
  const r = await fetchFn(u, { headers: UA, ...cached });
  if (!r.ok) throw new Error(`geckoterminal HTTP ${r.status}`);
  return parseOhlcv(await r.json());
}

/** GeckoTerminal pool -> the same compact stats as parseStats (second source when DexScreener refuses us). */
export function parseGeckoPool(json) {
  const a = json?.data?.attributes;
  if (!a) return null;
  const num = (x) => (x == null || x === "" || !Number.isFinite(Number(x)) ? null : Number(x));
  const fdv = num(a.fdv_usd), ch = a.price_change_percentage ?? {}, tx = a.transactions?.h24 ?? {};
  return {
    priceUsd: num(a.base_token_price_usd), priceNative: num(a.base_token_price_native_currency),
    marketCap: num(a.market_cap_usd) ?? fdv, fdv,
    liquidityUsd: num(a.reserve_in_usd),
    volume24h: num(a.volume_usd?.h24),
    change: { m5: num(ch.m5), h1: num(ch.h1), h6: num(ch.h6), h24: num(ch.h24) },
    txns24h: { buys: num(tx.buys), sells: num(tx.sells) },
    pairCreatedAt: a.pool_created_at ? Date.parse(a.pool_created_at) : null,
    url: `https://dexscreener.com/${XFLOP.network}/${XFLOP.pair}`,
  };
}

/** Live pair stats: DexScreener first, GeckoTerminal when it fails. Throws when both fail. @param {typeof fetch} fetchFn */
export async function tokenStats(fetchFn) {
  let why = "";
  try {
    const r = await fetchFn(`https://api.dexscreener.com/latest/dex/pairs/${XFLOP.network}/${XFLOP.pair}`, { headers: UA, ...cached });
    if (r.ok) { const s = parseStats(await r.json()); if (s?.priceUsd > 0 && s?.priceNative > 0) return { ...s, source: "dexscreener" }; why = "dexscreener: no price"; }
    else why = `dexscreener HTTP ${r.status}`;
  } catch (e) { why = `dexscreener: ${e.message}`; }
  const g = await fetchFn(`https://api.geckoterminal.com/api/v2/networks/${XFLOP.network}/pools/${XFLOP.pair}`, { headers: UA, ...cached });
  if (!g.ok) throw new Error(`${why}; geckoterminal HTTP ${g.status}`);
  const s = parseGeckoPool(await g.json());
  if (!(s?.priceUsd > 0 && s?.priceNative > 0)) throw new Error(`${why}; geckoterminal: no price`);
  return { ...s, source: "geckoterminal" };
}

/**
 * Stats from data we hold ourselves: the swap log (price in ETH, volume, trades), the supply feed and the
 * on-chain ETH/USDG price. No liquidity figure: it cannot be read reliably from pool state. The 24h change is of
 * the ETH price (changeIn: "ETH"), so it differs from a USD change by however much ETH itself moved.
 * @param {D1Database} db @param {typeof fetch} fetchFn
 */
export async function ownStats(db, fetchFn, now = Date.now()) {
  const ethUsd = await ethUsdOnChain(fetchFn);
  if (!ethUsd) throw new Error("eth price not readable on-chain");
  const day = now - 86_400_000;
  const [last, ago, vol, sup, first] = await Promise.all([
    db.prepare("SELECT price_eth, ts FROM token_swaps ORDER BY block DESC, log_index DESC LIMIT 1").first(),
    db.prepare("SELECT price_eth FROM token_swaps WHERE ts <= ? ORDER BY block DESC, log_index DESC LIMIT 1").bind(day).first(),
    db.prepare("SELECT SUM(eth) AS eth, SUM(CASE WHEN side = 'buy' THEN 1 ELSE 0 END) AS buys, SUM(CASE WHEN side = 'sell' THEN 1 ELSE 0 END) AS sells FROM token_swaps WHERE ts > ?").bind(day).first(),
    db.prepare("SELECT v FROM kv WHERE k = 'supply'").first().catch(() => null),
    db.prepare("SELECT MIN(ts) AS ts FROM token_swaps").first(),
  ]);
  if (!(last?.price_eth > 0)) throw new Error("no swaps in the log");
  let total = 1e9;
  try { const s = JSON.parse(String(sup?.v ?? "{}")); if (s.total > 0) total = s.total; } catch {}
  const priceNative = Number(last.price_eth), priceUsd = priceNative * ethUsd, cap = Math.round(priceUsd * total);
  const h24 = ago?.price_eth > 0 ? Math.round((priceNative / Number(ago.price_eth) - 1) * 10000) / 100 : null;
  return {
    priceUsd, priceNative, marketCap: cap, fdv: Math.round(priceUsd * 1e9), liquidityUsd: null,
    volume24h: Math.round(Number(vol?.eth ?? 0) * ethUsd * 100) / 100,
    change: { m5: null, h1: null, h6: null, h24 },
    txns24h: { buys: Number(vol?.buys ?? 0), sells: Number(vol?.sells ?? 0) },
    pairCreatedAt: first?.ts ? Number(first.ts) : null,
    url: `https://dexscreener.com/${XFLOP.network}/${XFLOP.pair}`,
    source: "flopx-chain", ethUsd,
    changeIn: "ETH", // we keep no ETH/USD history, so the 24h change is of the price in ETH, not in USD
  };
}

/** How long the last good stats may stand in when every source fails. */
export const STATS_MAX_AGE = 6 * 3_600_000;

/**
 * tokenStats(), then ownStats(), with a last-known-good copy in the kv table: saved at most once a minute, served (marked stale)
 * for up to STATS_MAX_AGE when the live sources fail. Returns null when there is nothing fresh enough.
 * @param {D1Database} db @param {typeof fetch} fetchFn
 */
export async function tokenStatsSafe(db, fetchFn, now = Date.now()) {
  const row = await db.prepare("SELECT v, ts FROM kv WHERE k = 'token_stats'").first().catch(() => null);
  try {
    let s;
    try { s = await tokenStats(fetchFn); }
    catch (e) { s = await ownStats(db, fetchFn, now).catch((e2) => { throw new Error(`${e.message}; own: ${e2.message}`); }); }
    if (!row || now - Number(row.ts) > 60_000)
      await db.prepare("INSERT INTO kv (k, v, ts) VALUES ('token_stats', ?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v, ts = excluded.ts").bind(JSON.stringify(s), now).run().catch(() => {});
    return { ...s, asOf: now };
  } catch (e) {
    if (row && now - Number(row.ts) <= STATS_MAX_AGE) { try { return { ...JSON.parse(String(row.v)), asOf: Number(row.ts), stale: true }; } catch {} }
    console.warn(`token stats unavailable: ${e.message}`);
    return null;
  }
}
