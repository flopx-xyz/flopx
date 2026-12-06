-- Hourly average of the index per GPU. Baskets used to re-read every 5-minute point since their base on each run,
-- which grew without bound; they read this table instead. The collector keeps the running hour up to date.
CREATE TABLE IF NOT EXISTS hourly (
  gpu TEXT    NOT NULL,
  t   INTEGER NOT NULL,   -- start of the hour, unix ms
  v   REAL    NOT NULL,   -- mean idx over the runs of the hour
  n   INTEGER NOT NULL,   -- runs in the hour
  PRIMARY KEY (gpu, t)
);
INSERT OR REPLACE INTO hourly (gpu, t, v, n) SELECT gpu, (ts / 3600000) * 3600000, AVG(idx), COUNT(*) FROM points GROUP BY gpu, (ts / 3600000);
