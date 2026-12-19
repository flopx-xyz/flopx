-- FLOPX D1 schema. Apply with: npx wrangler d1 execute flopx --file=schema.sql (add --remote for production)

-- One row per collection run (every 5 minutes).
CREATE TABLE IF NOT EXISTS runs (
  ts        INTEGER PRIMARY KEY,   -- unix ms
  method    INTEGER NOT NULL,      -- index method version
  providers TEXT    NOT NULL       -- JSON: [{id,name,ok,observations,error?}]
);

-- One row per GPU per run.
CREATE TABLE IF NOT EXISTS points (
  gpu         TEXT    NOT NULL,
  ts          INTEGER NOT NULL,
  idx         REAL    NOT NULL,    -- index price, USD per GPU-hour
  min         REAL    NOT NULL,
  max         REAL    NOT NULL,
  providers   INTEGER NOT NULL,
  offers      INTEGER NOT NULL,    -- GPUs listed
  available   INTEGER,             -- GPUs rentable right now (null if no source reports it)
  by_provider TEXT    NOT NULL,    -- JSON: {provider: price the index is the median of} (v2: smoothed over 1 hour)
  raw_provider TEXT,               -- JSON: {provider: median of this run} (v2)
  held        TEXT,                -- JSON: {provider: unix ms of its last run with data} for held prices (v4), or null
  PRIMARY KEY (gpu, ts)
);

CREATE INDEX IF NOT EXISTS points_ts ON points (ts);

-- Hourly average of the index per GPU, kept by the collector (see store): what baskets are built from.
CREATE TABLE IF NOT EXISTS hourly (
  gpu TEXT    NOT NULL,
  t   INTEGER NOT NULL,   -- start of the hour, unix ms
  v   REAL    NOT NULL,   -- mean idx over the runs of the hour
  n   INTEGER NOT NULL,   -- runs in the hour
  PRIMARY KEY (gpu, t)
);

-- Use of the API: one counter per day, endpoint and kind of caller (site, browser, bot, program, check).
-- Nothing about the caller is stored. See src/usage.js.
CREATE TABLE IF NOT EXISTS api_hits (
  day  TEXT    NOT NULL,   -- UTC date, YYYY-MM-DD
  path TEXT    NOT NULL,   -- endpoint, variable parts replaced: /v1/history/{gpu}
  kind TEXT    NOT NULL,
  n    INTEGER NOT NULL,
  PRIMARY KEY (day, path, kind)
);

-- Use of the API by product: requests that carry ?src=<name> are counted per day, product and endpoint.
-- Only names listed in src/usage.js are kept, anything else is "other". Nothing else about the caller is stored.
CREATE TABLE IF NOT EXISTS api_src (
  day  TEXT    NOT NULL,   -- UTC date, YYYY-MM-DD
  src  TEXT    NOT NULL,   -- product name from the list, or "other"
  path TEXT    NOT NULL,   -- endpoint, as in api_hits
  n    INTEGER NOT NULL,
  PRIMARY KEY (day, src, path)
);
