-- Add 'name' column to lead_searches table for user-friendly naming
ALTER TABLE lead_searches ADD COLUMN IF NOT EXISTS name TEXT;

-- Add comment
COMMENT ON COLUMN lead_searches.name IS 'User-friendly name for the lead search, auto-generated or user-edited';
