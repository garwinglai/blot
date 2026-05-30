-- ════════════════════════════════════════════════════════════════════════
-- scripts/dev-launch-gates.sql
--
-- Dev helper for testing PreLaunchGates failure paths without losing your
-- real Meta integration state (page_id, page_name, ad_account_id, token).
--
-- ── One-time setup (run the whole file once in Supabase SQL editor) ──
-- Creates a dev_integrations_snapshot table and three plpgsql functions:
--   dev_gate_snapshot()                    — capture current Meta rows
--   dev_gate_fail('<gate>')                — apply a failure state
--   dev_gate_revert()                      — restore from snapshot
--
-- ── Daily workflow ──
--   1. IMPORTANT: reconnect Meta in-app first so real page_id/page_name
--      are present on your rows, then:
--        SELECT * FROM dev_gate_snapshot();
--   2. Apply a failure:
--        SELECT dev_gate_fail('meta_account');         -- disconnected
--        SELECT dev_gate_fail('meta_account_expired'); -- token revoked
--        SELECT dev_gate_fail('facebook_page');        -- no page selected
--        SELECT dev_gate_fail('funding_source');       -- cascades via meta_account*
--        SELECT dev_gate_fail('pixel');                -- cascades via meta_account*
--   3. Click Refresh on the launch panel (busts SWR cache).
--   4. When done:
--        SELECT * FROM dev_gate_revert();
--
-- * funding_source / pixel hit Meta's live API and can't be fully faked
--   from the DB. The cascade lets you see the row render in its
--   "Connect Meta first" fallback state. To exercise the *true* missing-
--   funding or missing-pixel paths, point the route at a second ad account
--   that's empty (mark all OTHER rows is_active = false manually).
-- ════════════════════════════════════════════════════════════════════════

-- ─────────────────────────────────────────────────────────────────────
-- Snapshot table. Stores only is_active + metadata — no access_token,
-- which lives in its own column and is never copied here.
-- ─────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS dev_integrations_snapshot (
  integration_id uuid PRIMARY KEY,
  user_id uuid NOT NULL,
  is_active boolean NOT NULL,
  metadata jsonb,
  captured_at timestamptz NOT NULL DEFAULT now()
);

-- Default test user for these helpers. Override by passing a uuid arg.
CREATE OR REPLACE FUNCTION _dev_gate_user(target uuid)
RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT COALESCE(target, '9f1e3e8e-807c-4bec-8678-4d1339812bd1'::uuid);
$$;

-- ─────────────────────────────────────────────────────────────────────
-- dev_gate_snapshot(target_user) — capture current Meta integration rows.
-- Overwrites any prior snapshot for this user.
-- ─────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION dev_gate_snapshot(target_user uuid DEFAULT NULL)
RETURNS TABLE (
  integration_id uuid,
  ad_account_id text,
  is_active boolean,
  page_id text,
  page_name text
)
LANGUAGE plpgsql AS $$
DECLARE
  uid uuid := _dev_gate_user(target_user);
BEGIN
  DELETE FROM dev_integrations_snapshot WHERE user_id = uid;

  INSERT INTO dev_integrations_snapshot (integration_id, user_id, is_active, metadata)
  SELECT ui.id, ui.user_id, ui.is_active, ui.metadata
  FROM user_integrations ui
  WHERE ui.user_id = uid AND ui.platform = 'meta';

  RETURN QUERY
  SELECT s.integration_id,
         ui.ad_account_id,
         s.is_active,
         s.metadata->>'page_id',
         s.metadata->>'page_name'
  FROM dev_integrations_snapshot s
  JOIN user_integrations ui ON ui.id = s.integration_id
  WHERE s.user_id = uid;
END;
$$;

-- ─────────────────────────────────────────────────────────────────────
-- dev_gate_fail(gate, target_user) — apply a failure state. Refuses to
-- run if no snapshot exists, so revert is always possible.
-- ─────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION dev_gate_fail(gate text, target_user uuid DEFAULT NULL)
RETURNS text
LANGUAGE plpgsql AS $$
DECLARE
  uid uuid := _dev_gate_user(target_user);
BEGIN
  IF NOT EXISTS (SELECT 1 FROM dev_integrations_snapshot WHERE user_id = uid) THEN
    RAISE EXCEPTION 'No snapshot for user %. Run SELECT * FROM dev_gate_snapshot(); first.', uid;
  END IF;

  CASE gate
    WHEN 'meta_account' THEN
      UPDATE user_integrations SET is_active = false
      WHERE user_id = uid AND platform = 'meta';
      RETURN 'meta_account: all Meta rows deactivated';

    WHEN 'meta_account_expired' THEN
      UPDATE user_integrations
      SET metadata = COALESCE(metadata, '{}'::jsonb) || '{"needs_reconnection": true}'::jsonb
      WHERE user_id = uid AND platform = 'meta';
      RETURN 'meta_account: needs_reconnection=true on all Meta rows';

    WHEN 'facebook_page' THEN
      UPDATE user_integrations
      SET metadata = COALESCE(metadata, '{}'::jsonb) - 'page_id' - 'page_name'
      WHERE user_id = uid AND platform = 'meta';
      RETURN 'facebook_page: page_id/page_name stripped from all Meta rows';

    WHEN 'funding_source', 'pixel' THEN
      UPDATE user_integrations SET is_active = false
      WHERE user_id = uid AND platform = 'meta';
      RETURN gate || ': cascaded via meta_account fail. ' ||
        'Real "missing ' || gate || '" path requires pointing the route at an empty ad account.';

    ELSE
      RAISE EXCEPTION 'Unknown gate: %. Valid: meta_account | meta_account_expired | facebook_page | funding_source | pixel', gate;
  END CASE;
END;
$$;

-- ─────────────────────────────────────────────────────────────────────
-- dev_gate_revert(target_user) — restore is_active + metadata from
-- snapshot. Leaves access_token and other columns untouched.
-- ─────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION dev_gate_revert(target_user uuid DEFAULT NULL)
RETURNS TABLE (integration_id uuid, ad_account_id text, is_active boolean, page_id text)
LANGUAGE plpgsql AS $$
DECLARE
  uid uuid := _dev_gate_user(target_user);
BEGIN
  IF NOT EXISTS (SELECT 1 FROM dev_integrations_snapshot WHERE user_id = uid) THEN
    RAISE EXCEPTION 'No snapshot for user %. Nothing to revert to.', uid;
  END IF;

  UPDATE user_integrations ui
  SET is_active = s.is_active,
      metadata = s.metadata
  FROM dev_integrations_snapshot s
  WHERE s.integration_id = ui.id AND s.user_id = uid;

  RETURN QUERY
  SELECT ui.id,
         ui.ad_account_id,
         ui.is_active,
         ui.metadata->>'page_id'
  FROM user_integrations ui
  WHERE ui.user_id = uid AND ui.platform = 'meta';
END;
$$;
