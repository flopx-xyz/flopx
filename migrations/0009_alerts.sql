-- Price alerts: a webhook per wallet, fired once when the GPU index crosses the price.
CREATE TABLE IF NOT EXISTS alerts (
  id          TEXT PRIMARY KEY,
  owner       TEXT NOT NULL,      -- wallet address of the API key
  gpu         TEXT NOT NULL,
  op          TEXT NOT NULL,      -- below | above
  price       REAL NOT NULL,      -- USD per GPU-hour
  url         TEXT NOT NULL,      -- https webhook
  secret      TEXT NOT NULL,      -- HMAC key for X-FLOPX-Signature
  armed       INTEGER NOT NULL,   -- 1 = fires when the condition becomes true
  active      INTEGER NOT NULL,   -- 0 after too many failed deliveries
  created     INTEGER NOT NULL,
  last_fired  INTEGER,
  fires       INTEGER NOT NULL,
  fails       INTEGER NOT NULL,
  last_status INTEGER
);
CREATE INDEX IF NOT EXISTS alerts_owner ON alerts (owner);
