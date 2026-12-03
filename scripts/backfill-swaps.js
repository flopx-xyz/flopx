// One-off: pull all $XFLOP swaps from Robinhood Chain and write them as SQL for D1.
// node scripts/backfill-swaps.js > .wrangler/swaps.sql
// npx wrangler d1 execute flopx --remote --file=.wrangler/swaps.sql
import { fetchSwaps, LAUNCH_BLOCK, RPC, GT_LOG_BASE } from "../src/swaps.js";

const head = await (await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" },
  body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_blockNumber", params: [] }) })).json();
const { swaps } = await fetchSwaps(fetch, LAUNCH_BLOCK, parseInt(head.result, 16));
// Blocks the cron already filled from GeckoTerminal (log_index >= GT_LOG_BASE) are left alone, so trades are not doubled.
for (const s of swaps)
  console.log(`INSERT OR IGNORE INTO token_swaps (block, log_index, ts, price_eth, eth, side) SELECT ${s.block}, ${s.logIndex}, ${s.ts}, ${s.priceEth}, ${s.eth}, '${s.side}' WHERE NOT EXISTS (SELECT 1 FROM token_swaps WHERE block = ${s.block} AND log_index >= ${GT_LOG_BASE});`);
console.error(`${swaps.length} swaps`);
