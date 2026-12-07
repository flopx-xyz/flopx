-- Use of the API: one counter per day, endpoint and kind of caller (site, browser, bot, program, check).
-- Nothing about the caller is stored. See src/usage.js.
CREATE TABLE IF NOT EXISTS api_hits (
  day  TEXT    NOT NULL,   -- UTC date, YYYY-MM-DD
  path TEXT    NOT NULL,   -- endpoint, variable parts replaced: /v1/history/{gpu}
  kind TEXT    NOT NULL,
  n    INTEGER NOT NULL,
  PRIMARY KEY (day, path, kind)
);
