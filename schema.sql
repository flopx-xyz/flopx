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
  PRIMARY KEY (gpu, ts)
);

CREATE INDEX IF NOT EXISTS points_ts ON points (ts);
