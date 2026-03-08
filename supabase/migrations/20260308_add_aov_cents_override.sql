-- User-editable AOV override on business_profiles
-- When set, this takes priority over the computed AOV from product asset prices.

ALTER TABLE business_profiles ADD COLUMN IF NOT EXISTS aov_cents_override INTEGER;
