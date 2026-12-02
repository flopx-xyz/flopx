-- v0.5: GPUs rentable right now, per GPU per run.
ALTER TABLE points ADD COLUMN available INTEGER;
