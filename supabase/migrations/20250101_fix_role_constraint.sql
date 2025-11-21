-- Fix role constraint to use 'owner' instead of 'owners'
-- This updates the existing constraint if the migration was already run

-- Step 1: First, drop the existing constraint so we can update the data
ALTER TABLE user_profiles 
DROP CONSTRAINT IF EXISTS user_profiles_role_check;

-- Step 2: Update any existing 'owners' values to 'owner' (while constraint is dropped)
UPDATE user_profiles 
SET role = 'owner' 
WHERE role = 'owners';

-- Step 3: Set any NULL values to 'user' (default)
UPDATE user_profiles 
SET role = 'user' 
WHERE role IS NULL;

-- Step 4: Now add the new constraint with 'owner' (singular)
ALTER TABLE user_profiles 
ADD CONSTRAINT user_profiles_role_check CHECK (role IN ('user', 'owner'));

