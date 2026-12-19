-- Use of the API by product: requests that carry ?src=<name> are counted per day, product and endpoint.
-- Only names listed in src/usage.js are kept, anything else is "other". Nothing else about the caller is stored.
CREATE TABLE IF NOT EXISTS api_src (
  day  TEXT    NOT NULL,   -- UTC date, YYYY-MM-DD
  src  TEXT    NOT NULL,   -- product name from the list, or "other"
  path TEXT    NOT NULL,   -- endpoint, as in api_hits
  n    INTEGER NOT NULL,
  PRIMARY KEY (day, src, path)
);
