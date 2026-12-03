-- Small key/value store for values read on-chain by the cron (e.g. $XFLOP supply), served when the RPC is unavailable.
CREATE TABLE IF NOT EXISTS kv (
  k  TEXT PRIMARY KEY,
  v  TEXT NOT NULL,
  ts INTEGER NOT NULL
);
