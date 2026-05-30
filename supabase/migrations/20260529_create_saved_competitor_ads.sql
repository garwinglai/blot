-- ============================================================
-- saved_competitor_ads — user-scoped store for ads saved out of
-- the Research panel.
--
-- Why: users want competitor ads they bookmark to persist across
-- sessions. The Search tab is ephemeral (per chat-turn from the
-- Meta Ad Library API); the Saved tab is durable.
--
-- ad_data carries the full Ad Library payload we already render
-- in CompetitorAdCard — page_name, ad_creative_bodies,
-- ad_snapshot_url, ad_delivery_start_time, publisher_platforms,
-- etc. Storing the snapshot decouples the saved view from any
-- future Ad Library schema changes and from the ad still being
-- live (a saved ad stays viewable even if the brand kills it).
--
-- UNIQUE (user_id, meta_ad_id) prevents accidental duplicates
-- when the same ad appears across multiple searches.
-- ============================================================

CREATE TABLE IF NOT EXISTS saved_competitor_ads (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  meta_ad_id  TEXT NOT NULL,
  search_term TEXT,
  ad_data     JSONB NOT NULL,
  saved_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, meta_ad_id)
);

CREATE INDEX IF NOT EXISTS idx_saved_competitor_ads_user_saved_at
  ON saved_competitor_ads (user_id, saved_at DESC);

ALTER TABLE saved_competitor_ads ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own saved competitor ads"
  ON saved_competitor_ads FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can save competitor ads"
  ON saved_competitor_ads FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can unsave their competitor ads"
  ON saved_competitor_ads FOR DELETE USING (auth.uid() = user_id);

COMMENT ON TABLE saved_competitor_ads IS
  'User bookmarks of competitor ads pulled from the Meta Ad Library via the Research panel.';

COMMENT ON COLUMN saved_competitor_ads.meta_ad_id IS
  'The Ad Library "id" field for the source ad. Combined with user_id for uniqueness.';

COMMENT ON COLUMN saved_competitor_ads.ad_data IS
  'Full Ad Library payload captured at save time. Frozen snapshot — never updated.';
