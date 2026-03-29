-- Cursor state for resumable cron runs
CREATE TABLE cron_state (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  cursor_key TEXT NOT NULL,
  cursor_value TEXT,
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, cursor_key)
);

ALTER TABLE cron_state ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own state" ON cron_state FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own state" ON cron_state FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own state" ON cron_state FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own state" ON cron_state FOR DELETE USING (auth.uid() = user_id);
CREATE POLICY "Service can insert state" ON cron_state FOR INSERT WITH CHECK (true);
CREATE POLICY "Service can update state" ON cron_state FOR UPDATE USING (true);
