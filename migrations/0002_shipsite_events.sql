-- Contract event table read by Shipsite's copy. Shape: id TEXT, name, path,
-- props JSON text, occurred_at ISO, sid. The legacy shipsite_site_events table
-- is left in place with its existing rows untouched.
CREATE TABLE IF NOT EXISTS shipsite_events (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  path TEXT,
  props TEXT,
  occurred_at TEXT NOT NULL,
  sid TEXT
);
CREATE INDEX IF NOT EXISTS idx_shipsite_events_name_time ON shipsite_events(name, occurred_at);
