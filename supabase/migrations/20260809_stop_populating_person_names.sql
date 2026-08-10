-- Stop populating person-name columns on user_profiles.
--
-- handle_new_user() split the Google OAuth display name into full_name / f_name
-- / l_name. Nothing in the product collects, edits, or shows a person's first or
-- last name, so those columns were write-only noise that then got mistaken for
-- the business name in the admin dashboards.
--
-- The business name has a real home: business_profiles.business_name, written by
-- the onboarding scrape and the brand kit. Admin reads that now.
--
-- No data is lost. auth.users.raw_user_meta_data->>'full_name' still holds the
-- OAuth name, and useUser.js already reads the display name from the auth
-- session rather than from user_profiles. When we do add real name fields to the
-- user profile, they get collected deliberately instead of guessed by splitting
-- a string on the first space (which mangles middle names and two-word surnames).

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
-- Pin search_path: a SECURITY DEFINER function without one resolves unqualified
-- names against the caller's path. Clears a security advisor warning too.
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO public.user_profiles (user_id, email)
  VALUES (NEW.id, NEW.email);
  RETURN NEW;
END;
$$;

-- Clear what the old trigger already wrote, so the columns are uniformly empty
-- rather than populated for pre-migration accounts and null for everyone after.
UPDATE public.user_profiles
SET full_name = NULL, f_name = NULL, l_name = NULL
WHERE full_name IS NOT NULL OR f_name IS NOT NULL OR l_name IS NOT NULL;
