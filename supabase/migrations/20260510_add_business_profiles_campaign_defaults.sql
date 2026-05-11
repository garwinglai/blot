-- Add per-business campaign defaults JSONB.
--
-- Each intake card (geo, pixel, audience, etc.) has a "Save as default for
-- future campaigns" checkbox. When the user opts in, the choice is mirrored
-- here so future conversation seeds can pre-populate working_draft.user_inputs
-- and skip re-asking the same question.
--
-- Shape (validated by Zod at the app boundary):
--
--   {
--     "geo": {
--       "intent": { "countries": ["US"], "regions": [], "radius_miles": null, "label": "United States" },
--       "behavior": "use_default" | "ask_every_time"
--     },
--     "pixel": {
--       "id": "1111146234549821",
--       "behavior": "use_default" | "ask_every_time"
--     }
--     // future: audience_role, optimization_event, schedule, kill_cpa, etc.
--   }
--
-- "behavior" semantics:
--   "use_default"     — pre-fill from this default on new conversations; no card surfaces
--   "ask_every_time"  — explicitly opted out of defaulting; always show the card
--   <key absent>      — never set a default; show the card (same effect as ask_every_time)
--
-- Why JSONB over typed columns: this is a per-user preferences blob accessed
-- as a unit at conversation seed and written one key at a time when the user
-- toggles a checkbox. We never query/filter across users on these fields.
-- Adding new defaults later (audience role, optimization event, schedule,
-- kill CPA) doesn't require migrations — just a new key.

ALTER TABLE business_profiles
  ADD COLUMN IF NOT EXISTS campaign_defaults JSONB NOT NULL DEFAULT '{}'::jsonb;

COMMENT ON COLUMN business_profiles.campaign_defaults IS
  'Per-business campaign defaults the strategist auto-pulls on new conversations. Shape: { geo: { intent, behavior }, pixel: { id, behavior }, ... }. Each top-level key is one defaultable input; behavior is "use_default" | "ask_every_time". App-layer Zod validates shape.';
