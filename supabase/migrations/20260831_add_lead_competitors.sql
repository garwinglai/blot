-- Competitor research on the pre-signup lead.
--
-- ⚠️ ONE COLUMN, NOT A TABLE. Everything about a lead lives on its row and dies
-- with it: the whole record exists for one 20-minute session and is either
-- claimed into a real account or pruned. A child table would buy referential
-- integrity for data that has no second reader and would need its own RLS,
-- its own prune, and its own join on every read of the panel.
--
-- Shape, written by services/onboarding/competitorResearch.js:
--   {
--     keyword: "the words actually searched",
--     brands: [
--       { page_id, page_name, ads: [ <normalized ad>, ... ] },   -- 3 of these
--       ...
--     ],
--     -- ⚠️ BEHIND THE SIGNUP WALL. leadStore.toPublicCompetitors strips this
--     -- before the row is ever serialized to a browser, exactly as
--     -- toPublicAudit strips the landing-page findings. The COUNT survives so
--     -- the wall has a shape; the reading itself does not.
--     winners: [ { pattern, why, applies_to } ],
--   }
--
-- Nullable with no default: a lead whose competitor search failed, or one
-- created before this column existed, is a lead with no competitor tab. The
-- panel already renders per-half, so a missing half costs a tab and nothing else.
ALTER TABLE onboarding_leads
  ADD COLUMN IF NOT EXISTS competitors JSONB;

-- No index. This column is only ever read by the token lookup that already
-- fetches the whole row, and it is never filtered on.
