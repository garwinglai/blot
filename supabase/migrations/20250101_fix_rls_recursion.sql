-- Fix infinite recursion in RLS policies for user_profiles
-- This migration creates security definer functions to check admin/owner status
-- without triggering RLS recursion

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

-- Drop and recreate the SELECT policy to use the function instead of direct query
DROP POLICY IF EXISTS "Admins can view all user profiles" ON user_profiles;
CREATE POLICY "Admins can view all user profiles" 
ON user_profiles FOR SELECT 
USING (
  auth.uid() = user_id OR is_current_user_admin()
);

-- Drop and recreate the UPDATE policy to use the functions instead of direct queries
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

