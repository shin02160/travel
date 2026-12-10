-- Apply only to the separately approved Quick Log database using a migration role.
-- This migration does not alter existing travel / Notion tables or grant app access.
BEGIN;
CREATE SCHEMA IF NOT EXISTS travel_quick_log;
REVOKE ALL ON SCHEMA travel_quick_log FROM PUBLIC;
CREATE TABLE IF NOT EXISTS travel_quick_log.schema_migrations (
  version INTEGER PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS travel_quick_log.records (
  kind TEXT NOT NULL,
  owner TEXT NOT NULL,
  id TEXT NOT NULL,
  value JSONB NOT NULL CHECK (jsonb_typeof(value) = 'object'),
  bytes BYTEA CHECK (bytes IS NULL OR octet_length(bytes) <= 3145728),
  PRIMARY KEY (kind, owner, id)
);
REVOKE ALL ON travel_quick_log.records, travel_quick_log.schema_migrations FROM PUBLIC;
INSERT INTO travel_quick_log.schema_migrations(version) VALUES(1) ON CONFLICT(version) DO NOTHING;
COMMIT;
