-- Canvas studio autosave. One row per (user, source image) holds the live editing
-- document — base reference + overlay layers + non-destructive crop — plus the
-- version gallery. This is in-progress editing state, NOT an asset: autosave never
-- touches the assets table or storage. Saving to Assets stays an explicit action.

CREATE TABLE IF NOT EXISTS canvas_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  -- Identifies the source image the session belongs to: the asset id when known,
  -- otherwise the source URL's stable storage path. Source-scoped, per the design.
  source_key TEXT NOT NULL,
  -- The (signed) source URL at save time, so restore can re-point it to a fresh
  -- signed URL if the original has rotated.
  source_image_url TEXT,
  doc JSONB NOT NULL DEFAULT '{}'::jsonb,        -- { activeId } — which image is active
  gallery JSONB NOT NULL DEFAULT '[]'::jsonb,    -- images, each with its own layers + crop (data URLs stripped)
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (user_id, source_key)
);

CREATE INDEX IF NOT EXISTS idx_canvas_sessions_lookup ON canvas_sessions(user_id, source_key);

ALTER TABLE canvas_sessions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own canvas sessions"
  ON canvas_sessions FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can create their own canvas sessions"
  ON canvas_sessions FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own canvas sessions"
  ON canvas_sessions FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "Users can delete their own canvas sessions"
  ON canvas_sessions FOR DELETE USING (auth.uid() = user_id);

CREATE TRIGGER update_canvas_sessions_updated_at
  BEFORE UPDATE ON canvas_sessions
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
