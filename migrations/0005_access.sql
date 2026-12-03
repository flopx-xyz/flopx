-- Wallet sign-in: one-time nonces and API keys (only the SHA-256 of a key is stored).
CREATE TABLE IF NOT EXISTS auth_nonces (
  nonce   TEXT PRIMARY KEY,
  address TEXT NOT NULL,
  created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS api_keys (
  hash    TEXT PRIMARY KEY,
  address TEXT NOT NULL UNIQUE,
  tier    TEXT NOT NULL,
  balance REAL NOT NULL,
  checked INTEGER NOT NULL,
  created INTEGER NOT NULL
);
