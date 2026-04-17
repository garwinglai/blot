-- Critical notification flag: prevents silent dismissal of important alerts
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS is_critical BOOLEAN DEFAULT false;
