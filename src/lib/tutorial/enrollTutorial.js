/**
 * Put a brand-new account into the welcome tutorial.
 *
 * ⚠️ CALLED FROM THE TWO PLACES `onboarding_completed` GOES TRUE, AND NOWHERE
 * ELSE. That is the whole eligibility rule, and it is structural rather than a
 * date cutoff: every account that existed before this shipped passed through
 * those writes long ago and will never pass through them again, so it can never
 * be enrolled and can never be locked out of its own workspace. A cutoff
 * timestamp would have had to be right about "new" forever; this cannot be wrong
 * about it at all.
 *
 * The two callers are:
 *   - services/onboarding/claimLead.js — the /start path, which is everyone today
 *   - app/api/onboarding/complete/route.js — the /signup fallback path
 *
 * ⚠️ IT NEVER OVERWRITES A TUTORIAL ALREADY IN PROGRESS. claimLead is idempotent
 * by design and can run twice (the layout claims as well as the callback), and
 * re-stamping would throw away the steps someone had already done.
 *
 * ⚠️ FAILING IS NOT FATAL, ON PURPOSE. This runs inside the write that finishes
 * onboarding. A tutorial nobody got is a worse first day; an account that could
 * not finish signing up is a lost customer.
 */
export async function enrollInTutorial(supabase, userId) {
  if (!userId) return false;
  try {
    const { data: profile } = await supabase
      .from("user_profiles")
      .select("getting_started")
      .eq("user_id", userId)
      .single();

    const gs = profile?.getting_started || {};
    if (gs.tutorial) return false; // already enrolled, or already finished

    await supabase
      .from("user_profiles")
      .update({
        getting_started: {
          ...gs,
          tutorial: { started_at: new Date().toISOString(), done: {}, skipped: {} },
        },
      })
      .eq("user_id", userId);
    return true;
  } catch (err) {
    console.warn("[tutorial] enrol failed:", err?.message);
    return false;
  }
}
