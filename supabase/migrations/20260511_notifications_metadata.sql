-- Generic JSONB bag for notification-specific identifiers.
--
-- Why: dedup queries currently rely on LIKE-matching the body text, which
-- collides on duplicate audience names ("Untitled list", same-named lists).
-- A first-class metadata column lets callers stamp { list_id: <uuid> } /
-- { audience_id: <id> } / etc. and dedup on a stable identifier.
--
-- Read pattern: .contains("metadata", { list_id: "abc-123" })
-- Write pattern: .insert({ ..., metadata: { list_id: "abc-123" } })
--
-- Existing rows get NULL by default — nullable on purpose so legacy callers
-- that don't know about the column keep working.

ALTER TABLE notifications ADD COLUMN IF NOT EXISTS metadata JSONB;

-- GIN index for fast contains-style lookups. Partial-index so we don't pay
-- for rows without metadata (most of the legacy table).
CREATE INDEX IF NOT EXISTS idx_notifications_metadata
  ON notifications USING gin (metadata)
  WHERE metadata IS NOT NULL;
