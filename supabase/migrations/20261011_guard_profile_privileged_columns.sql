-- A signed-in user may edit their own profile, but never the fields that grant power or skip billing.
--
-- Pre-launch audit 2026-10-11: "Users can update their own profile" allows every column, so a user
-- could set their own is_admin = true from the browser with the public key. is_current_user_admin()
-- reads that column, which opened every customer's profile and the waitlist to them. The same hole let
-- a user flip onboarding_completed, which creditGate.js trusts to decide whether a brand-kit import is free.
--
-- Blot's server writes these with the service role, which this guard leaves alone.

create or replace function public.guard_user_profile_privileged_columns()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if coalesce(auth.role(), '') in ('authenticated', 'anon') and (
    new.is_admin is distinct from old.is_admin
    or new.role is distinct from old.role
    or new.onboarding_completed is distinct from old.onboarding_completed
    or new.onboarding_completed_at is distinct from old.onboarding_completed_at
    or new.user_id is distinct from old.user_id
  ) then
    raise exception 'These profile fields can only be changed by Blot.' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists guard_user_profile_privileged_columns on public.user_profiles;
create trigger guard_user_profile_privileged_columns
  before update on public.user_profiles
  for each row execute function public.guard_user_profile_privileged_columns();

-- A profile a user makes for themselves starts as a plain user who has not finished onboarding
-- (the insert policy only checks user_id). Signup's own row (handle_new_user) gets these anyway.
create or replace function public.guard_user_profile_privileged_insert()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if coalesce(auth.role(), '') in ('authenticated', 'anon') then
    new.is_admin := false;
    new.role := 'user';
    new.onboarding_completed := false;
    new.onboarding_completed_at := null;
  end if;
  return new;
end;
$$;

drop trigger if exists guard_user_profile_privileged_insert on public.user_profiles;
create trigger guard_user_profile_privileged_insert
  before insert on public.user_profiles
  for each row execute function public.guard_user_profile_privileged_insert();
