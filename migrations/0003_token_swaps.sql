-- v0.6: $XFLOP trades from Uniswap v4 Swap events (Robinhood Chain), for the token chart.
CREATE TABLE IF NOT EXISTS token_swaps (
  block     INTEGER NOT NULL,
  log_index INTEGER NOT NULL,
  ts        INTEGER NOT NULL,  -- unix ms (block timestamp)
  price_eth REAL    NOT NULL,  -- ETH per XFLOP after the swap
  eth       REAL    NOT NULL,  -- ETH side of the swap, absolute
  side      TEXT    NOT NULL,  -- buy | sell
  PRIMARY KEY (block, log_index)
);
CREATE INDEX IF NOT EXISTS token_swaps_ts ON token_swaps (ts);
