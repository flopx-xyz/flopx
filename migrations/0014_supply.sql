-- GPUs listed and free per provider in a run, so availability can be compared across marketplaces.
-- JSON {provider: {listed: n, free: n|null}}; free is null when that provider does not report it. Null on older rows.
ALTER TABLE points ADD COLUMN supply TEXT;
