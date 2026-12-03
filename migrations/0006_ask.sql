-- Ask FLOPX: questions per caller per UTC day.
CREATE TABLE IF NOT EXISTS ask_usage (
  id TEXT NOT NULL,
  day TEXT NOT NULL,
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (id, day)
);
