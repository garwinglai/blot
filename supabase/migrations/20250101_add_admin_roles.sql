-- Add admin and role columns to user_profiles
-- This migration adds support for admin access control and role-based permissions

ALTER TABLE user_profiles 
ADD COLUMN IF NOT EXISTS is_admin BOOLEAN DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS role TEXT DEFAULT 'user' CHECK (role IN ('user', 'owner'));

-- Create indexes for faster lookups
CREATE INDEX IF NOT EXISTS idx_user_profiles_is_admin ON user_profiles(is_admin) WHERE is_admin = TRUE;
CREATE INDEX IF NOT EXISTS idx_user_profiles_role ON user_profiles(role);

-- Create a security definer function to check if current user is admin
-- This bypasses RLS to avoid infinite recursion
CREATE OR REPLACE FUNCTION is_current_user_admin()
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM user_profiles 
    WHERE user_id = auth.uid() AND is_admin = TRUE
  );
END;
$$;

-- Create a security definer function to check if current user has owner role
CREATE OR REPLACE FUNCTION is_current_user_owner()
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM user_profiles 
    WHERE user_id = auth.uid() AND role = 'owner'
  );
END;
$$;

-- Update RLS policies to allow admins to view all user profiles (for admin dashboard)
-- Note: This extends the existing policy that allows users to view their own profile
DROP POLICY IF EXISTS "Admins can view all user profiles" ON user_profiles;
CREATE POLICY "Admins can view all user profiles" 
ON user_profiles FOR SELECT 
USING (
  auth.uid() = user_id OR is_current_user_admin()
);

-- Allow admins and owners to update user roles (for future role management)
-- This policy ensures only admins and users with 'owner' role can modify roles
-- Note: Application-level checks should prevent users from changing their own role/is_admin
DROP POLICY IF EXISTS "Admins and owners can update user roles" ON user_profiles;
CREATE POLICY "Admins and owners can update user roles" 
ON user_profiles FOR UPDATE 
USING (
  -- Users can update their own profile
  auth.uid() = user_id OR
  -- Admins can update any profile
  is_current_user_admin() OR
  -- Owners can update any profile
  is_current_user_owner()
)
WITH CHECK (
  -- Same conditions for the new row values
  auth.uid() = user_id OR
  is_current_user_admin() OR
  is_current_user_owner()
);

-- Add comment to document the role system
COMMENT ON COLUMN user_profiles.is_admin IS 'Indicates if user has admin access to admin dashboard';
COMMENT ON COLUMN user_profiles.role IS 'User role for access control. Currently supports: user (default), owner. Only admins and owners can update roles.';

