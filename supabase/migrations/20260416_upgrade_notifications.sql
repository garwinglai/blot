-- Link action notifications to lifecycle_actions + track read timestamps for re-surfacing
ALTER TABLE notifications ADD COLUMN action_id UUID REFERENCES lifecycle_actions(id) ON DELETE SET NULL;
ALTER TABLE notifications ADD COLUMN read_at TIMESTAMPTZ;
