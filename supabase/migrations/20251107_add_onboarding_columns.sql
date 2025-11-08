-- Add onboarding-related columns and tables
-- This migration creates business_profiles and branding tables

-- Add onboarding tracking and profile picture to user_profiles
ALTER TABLE user_profiles 
ADD COLUMN IF NOT EXISTS picture TEXT,
ADD COLUMN IF NOT EXISTS onboarding_completed BOOLEAN DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS onboarding_completed_at TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS onboarding_state JSONB;

-- Create business_profiles table (business information only)
CREATE TABLE IF NOT EXISTS business_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  business_name TEXT,
  business_description TEXT,
  business_location TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id)
);

-- Enable Row Level Security on business_profiles table
ALTER TABLE business_profiles ENABLE ROW LEVEL SECURITY;

-- Create policies for business_profiles
CREATE POLICY "Users can view their own business profiles" 
ON business_profiles FOR SELECT 
USING (auth.uid() = user_id);

CREATE POLICY "Users can insert their own business profiles" 
ON business_profiles FOR INSERT 
WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own business profiles" 
ON business_profiles FOR UPDATE 
USING (auth.uid() = user_id);

CREATE POLICY "Users can delete their own business profiles" 
ON business_profiles FOR DELETE 
USING (auth.uid() = user_id);

-- Add index for faster lookups
CREATE INDEX IF NOT EXISTS idx_business_profiles_user_id ON business_profiles(user_id);

-- Create branding table (linked to business_profiles)
CREATE TABLE IF NOT EXISTS branding (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES business_profiles(id) ON DELETE CASCADE,
  brand_colors TEXT,
  target_demographics TEXT,
  target_locations TEXT,
  value_proposition TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(business_id)
);

-- Enable Row Level Security on branding table
ALTER TABLE branding ENABLE ROW LEVEL SECURITY;

-- Create policies for branding (users can access branding for their businesses)
CREATE POLICY "Users can view branding for their businesses" 
ON branding FOR SELECT 
USING (
  business_id IN (
    SELECT id FROM business_profiles WHERE user_id = auth.uid()
  )
);

CREATE POLICY "Users can insert branding for their businesses" 
ON branding FOR INSERT 
WITH CHECK (
  business_id IN (
    SELECT id FROM business_profiles WHERE user_id = auth.uid()
  )
);

CREATE POLICY "Users can update branding for their businesses" 
ON branding FOR UPDATE 
USING (
  business_id IN (
    SELECT id FROM business_profiles WHERE user_id = auth.uid()
  )
);

CREATE POLICY "Users can delete branding for their businesses" 
ON branding FOR DELETE 
USING (
  business_id IN (
    SELECT id FROM business_profiles WHERE user_id = auth.uid()
  )
);

-- Add index for faster lookups
CREATE INDEX IF NOT EXISTS idx_branding_business_id ON branding(business_id);

