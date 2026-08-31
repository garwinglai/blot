/**
 * Does an account already exist for this address?
 *
 * ⚠️ TWO SURFACES ASK THIS AND THEY MUST AGREE. /api/account/check-email asks it
 * for the sign-in form, and /start asks it at step one so someone who already
 * has an account is sent to log in instead of being walked through an
 * onboarding they finished months ago. A second copy of "what counts as an
 * existing user" is how one surface says yes and the other says no for the same
 * person.
 *
 * ⚠️ IT CHECKS TWO PLACES BECAUSE ONE IS NOT ENOUGH. auth.users is the truth for
 * anyone who ever authenticated, but the admin listUsers filter is a fuzzy
 * search rather than an exact match, so the result is re-checked in JS.
 * user_profiles is the fallback for rows that exist without a matching auth
 * record.
 *
 * ⚠️ IT NEVER THROWS. A failure here must read as "we do not know", and every
 * caller has to treat that as "carry on" rather than "block". Refusing to let
 * someone start because an existence check errored is a far worse outcome than
 * showing a returning user one extra form.
 */

import { createAdminClient } from "@/services/database/admin";

/**
 * @param {string} email
 * @returns {Promise<{exists: boolean, provider: "google"|"email"|null}>}
 */
export async function accountExists(email) {
  const normalized = typeof email === "string" ? email.trim().toLowerCase() : "";
  if (!normalized) return { exists: false, provider: null };

  try {
    const admin = createAdminClient();

    const { data } = await admin.auth.admin.listUsers({ page: 1, perPage: 1, filter: normalized });
    // ⚠️ RE-CHECKED IN JS. `filter` is a search, not an equality test, so a near
    // miss would otherwise report a stranger's account as this person's.
    const user = data?.users?.find((u) => u.email?.toLowerCase() === normalized);
    if (user) {
      const isOAuth = user.identities?.some((id) => id.provider === "google");
      return { exists: true, provider: isOAuth ? "google" : "email" };
    }

    const { data: profile } = await admin
      .from("user_profiles")
      .select("email")
      .ilike("email", normalized)
      .maybeSingle();
    if (profile) return { exists: true, provider: "email" };

    return { exists: false, provider: null };
  } catch (err) {
    console.error("[accountExists] lookup failed:", err.message);
    return { exists: false, provider: null };
  }
}
