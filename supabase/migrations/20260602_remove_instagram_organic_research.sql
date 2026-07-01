-- ============================================================
-- Remove Instagram organic-content research data
--
-- Why: the Research panel's "Instagram posts/reels" feature was
-- removed — competitor ad research (Meta Ad Library) is the only
-- research surface now. Two JSONB conventions are left behind as
-- dead data and should be cleaned up:
--
--   1. saved_competitor_ads rows where ad_data.platform =
--      'instagram' — organic posts/reels the user bookmarked.
--      The table now holds Facebook ads only; these rows no
--      longer render (the panel filters them out) and can't be
--      re-created (the save path is gone).
--
--   2. chat_messages.metadata.content_research — the per-message
--      payload that drove the panel's Instagram tab. No code
--      reads or writes it anymore.
--
-- Idempotent: re-running is a no-op once the data is gone.
--
-- Note: organic saves also copied a poster image into the
-- `assets` storage bucket (ad_data.thumb_path). Those objects are
-- NOT removed here — Supabase blocks direct DELETE on
-- storage.objects (storage.protect_delete trigger); storage must
-- go through the Storage API. A stray object is harmless (per
-- thumbnailStore.removeStoredThumbnail), so we leave them. Run a
-- one-off Storage API sweep separately if you want them gone.
-- ============================================================

-- 1. Delete the organic saved rows.
DELETE FROM saved_competitor_ads
WHERE ad_data->>'platform' = 'instagram';

-- 2. Strip the dead content_research key from message metadata.
UPDATE chat_messages
SET metadata = metadata - 'content_research'
WHERE metadata ? 'content_research';
