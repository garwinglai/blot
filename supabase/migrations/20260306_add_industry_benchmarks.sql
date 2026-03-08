ALTER TABLE business_profiles ADD COLUMN IF NOT EXISTS industry_benchmarks JSONB;
ALTER TABLE business_profiles ADD COLUMN IF NOT EXISTS benchmarks_fetched_at TIMESTAMPTZ;
