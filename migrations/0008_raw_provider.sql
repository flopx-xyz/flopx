-- Method v2: keep each run's raw provider medians next to the smoothed by_provider, so the next run can smooth from them.
ALTER TABLE points ADD COLUMN raw_provider TEXT;
