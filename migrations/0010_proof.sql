-- Verifiable index: raw offers of every run (kept 90 days) and the roots written into oracle transactions.
CREATE TABLE IF NOT EXISTS raw_runs (
  ts   INTEGER PRIMARY KEY,   -- run time, unix ms (same as runs.ts)
  hash TEXT    NOT NULL,      -- sha256 hex of data
  data TEXT    NOT NULL       -- canonical JSON, served as-is by /v1/raw/{ts}
);
CREATE TABLE IF NOT EXISTS anchors (
  root    TEXT    PRIMARY KEY, -- sha256 hex over "ts:hash" lines of the runs
  from_ts INTEGER NOT NULL,
  to_ts   INTEGER NOT NULL,
  runs    INTEGER NOT NULL,
  tx      TEXT    NOT NULL,    -- oracle push transaction that carries the root
  at      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS anchors_to ON anchors (to_ts);
