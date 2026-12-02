// $XFLOP market data for the token page: candles (GeckoTerminal) and pair stats (DexScreener).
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

/** @param {typeof fetch} fetchFn */
export async function tokenStats(fetchFn) {
  const r = await fetchFn(`https://api.dexscreener.com/latest/dex/pairs/${XFLOP.network}/${XFLOP.pair}`, { headers: UA, ...cached });
  if (!r.ok) throw new Error(`dexscreener HTTP ${r.status}`);
  return parseStats(await r.json());
}
