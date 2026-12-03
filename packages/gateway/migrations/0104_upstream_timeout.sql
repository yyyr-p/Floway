ALTER TABLE upstreams ADD COLUMN timeout_seconds INTEGER DEFAULT NULL
  CHECK (timeout_seconds IS NULL OR (timeout_seconds >= 1 AND timeout_seconds <= 3600));
