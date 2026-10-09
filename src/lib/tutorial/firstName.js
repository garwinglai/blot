/**
 * The owner's first name for the tutorial's "Hi ___", or null.
 *
 * ⚠️ `user_profiles.f_name` IS ALMOST NEVER SET. Nothing in the app writes it
 * (2 of 14 profiles had one on 2026-10-08), so reading only that column greeted
 * nearly everyone by their BUSINESS name. Google hands over the name at sign-in
 * (`given_name`, `full_name`, `name` in user_metadata), so that is the fallback.
 * An email signup supplies no name at all; the caller falls back to the business.
 */
export function firstNameOf(user, profile) {
  const saved = String(profile?.f_name || "").trim();
  if (saved) return saved;
  const meta = user?.user_metadata || {};
  const given = String(meta.given_name || "").trim();
  if (given) return given;
  const full = String(meta.full_name || meta.name || "").trim();
  // Only a name-shaped value: an email address in `name` is not someone's name.
  if (!full || full.includes("@")) return null;
  return full.split(/\s+/)[0];
}
