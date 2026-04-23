-- Add business address fields to business_profiles.
-- Used by the intake geo step (local business targeting) and by Meta
-- adset targeting.geo_locations.custom_locations for radius-based campaigns.
-- Google Places resolves the human-readable address to structured components
-- plus lat/lng. place_id stored for reference so we can re-resolve without
-- a second autocomplete session if we ever need to.

ALTER TABLE business_profiles
  ADD COLUMN IF NOT EXISTS address_line1 text,
  ADD COLUMN IF NOT EXISTS address_line2 text,
  ADD COLUMN IF NOT EXISTS city text,
  ADD COLUMN IF NOT EXISTS region text,
  ADD COLUMN IF NOT EXISTS postal_code text,
  ADD COLUMN IF NOT EXISTS country text,
  ADD COLUMN IF NOT EXISTS latitude numeric(10, 7),
  ADD COLUMN IF NOT EXISTS longitude numeric(10, 7),
  ADD COLUMN IF NOT EXISTS place_id text;

COMMENT ON COLUMN business_profiles.address_line1 IS 'Street address line 1 (formatted address from Google Places when available).';
COMMENT ON COLUMN business_profiles.region IS 'State, province, or administrative area (ISO 3166-2 code preferred for US states, e.g. "CA").';
COMMENT ON COLUMN business_profiles.country IS 'ISO 3166-1 alpha-2 country code, e.g. "US".';
COMMENT ON COLUMN business_profiles.place_id IS 'Google Places place_id for reference (stable across queries).';
