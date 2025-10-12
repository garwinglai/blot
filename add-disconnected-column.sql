-- Add disconnected_at column if it doesn't exist
-- Run this in Supabase SQL Editor to update existing table

-- Check if column exists and add it
DO $$ 
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'user_integrations' 
    AND column_name = 'disconnected_at'
  ) THEN
    ALTER TABLE public.user_integrations 
    ADD COLUMN disconnected_at timestamptz;
    
    RAISE NOTICE 'Column disconnected_at added successfully';
  ELSE
    RAISE NOTICE 'Column disconnected_at already exists';
  END IF;
END $$;

