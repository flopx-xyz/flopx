-- x402 payments for FLOPX AI: on-chain transfers credited once, and a USD balance per paying wallet (micro-USD).
CREATE TABLE IF NOT EXISTS x402_payments (
  tx TEXT PRIMARY KEY,
  payer TEXT NOT NULL,
  asset TEXT NOT NULL,
  amount TEXT NOT NULL,
  usd_micro INTEGER NOT NULL,
  block INTEGER NOT NULL,
  at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS x402_payments_payer ON x402_payments (payer);
CREATE TABLE IF NOT EXISTS x402_balance (
  payer TEXT PRIMARY KEY,
  usd_micro INTEGER NOT NULL,
  spent_micro INTEGER NOT NULL DEFAULT 0,
  updated INTEGER NOT NULL
);
