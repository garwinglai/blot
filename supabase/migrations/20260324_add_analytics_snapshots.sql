-- Time-series analytics snapshots for tracking traffic/revenue trends over time.
-- Used by Blot's AI to correlate ad campaigns with traffic source shifts.

CREATE TABLE analytics_snapshots (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  snapshot_type TEXT NOT NULL,  -- 'traffic' | 'revenue'
  data JSONB NOT NULL,
  captured_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_analytics_snapshots_lookup
  ON analytics_snapshots(user_id, snapshot_type, captured_at DESC);

ALTER TABLE analytics_snapshots ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own snapshots"
  ON analytics_snapshots FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own snapshots"
  ON analytics_snapshots FOR INSERT
  WITH CHECK (auth.uid() = user_id);
