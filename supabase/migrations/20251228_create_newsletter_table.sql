-- Create newsletter subscribers table
CREATE TABLE IF NOT EXISTS newsletter (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create index on email for faster lookups
CREATE INDEX IF NOT EXISTS idx_newsletter_email ON newsletter(email);

-- Enable RLS
ALTER TABLE newsletter ENABLE ROW LEVEL SECURITY;

-- Allow inserts from authenticated and anonymous users (for public subscription)
CREATE POLICY "Allow public inserts" ON newsletter
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

-- Allow service role to read all
CREATE POLICY "Service role can read all" ON newsletter
  FOR SELECT
  TO service_role
  USING (true);
