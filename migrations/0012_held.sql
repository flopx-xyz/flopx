-- Method v4: providers with no data for over an hour whose last price is held in the median.
-- JSON {provider: unix ms of its last run with data}, null when nothing is held.
ALTER TABLE points ADD COLUMN held TEXT;
