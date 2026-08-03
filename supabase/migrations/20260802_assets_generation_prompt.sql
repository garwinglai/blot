-- Record how an AI image was made, so the prompt is readable everywhere the
-- image is (asset library preview, plan ads preview, canvas details).
--
-- generation_prompt holds the EXACT instruction sent to the image model — the
-- full string buildAdInstruction / buildEditInstruction produced, not a
-- summary. That is the only text that actually explains the pixels.
--
-- generation_source_asset_id points an edited image back at what it was edited
-- FROM, so the chain stays walkable: edit instruction here, original prompt one
-- hop away. Distinct from product_id (catalog link) and source_url (dedup key).
--
-- Both NULL for uploads and for every asset created before this migration —
-- the UI shows the prompt section only when there is one.

ALTER TABLE assets ADD COLUMN IF NOT EXISTS generation_prompt TEXT;
ALTER TABLE assets ADD COLUMN IF NOT EXISTS generation_source_asset_id UUID
  REFERENCES assets(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_assets_generation_source
  ON assets(generation_source_asset_id) WHERE generation_source_asset_id IS NOT NULL;
