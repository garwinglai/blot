import { newProgress } from "./tutorialSteps";

/**
 * Put a brand-new account into the welcome tutorial.
 *
 * ⚠️ CALLED WHERE `onboarding_completed` GOES TRUE FOR A /start ACCOUNT, AND
 * NOWHERE ELSE. That is the whole eligibility rule, and it is structural rather than a
 * date cutoff: every account that existed before this shipped passed through
 * those writes long ago and will never pass through them again, so it can never
 * be enrolled and can never be locked out of its own workspace. A cutoff
 * timestamp would have had to be right about "new" forever; this cannot be wrong
 * about it at all.
 *
 * The one caller is services/onboarding/claimLead.js, the /start path. The
 * /signup fallback (no website) is not enrolled: the tutorial's tasks all start
 * from a site Blot has read.
 *
 * ⚠️ IT NEVER OVERWRITES A TUTORIAL ALREADY IN PROGRESS. claimLead is idempotent
 * by design and can run twice (the layout claims as well as the callback), and
 * re-stamping would throw away the steps someone had already done.
 *
 * ⚠️ FAILING IS NOT FATAL, ON PURPOSE. This runs inside the write that finishes
 * onboarding. A tutorial nobody got is a worse first day; an account that could
 * not finish signing up is a lost customer.
 */
export async function enrollInTutorial(supabase, userId, { pullingProducts = false } = {}) {
  if (!userId) return null;
  try {
    const { data: profile } = await supabase
      .from("user_profiles")
      .select("getting_started")
      .eq("user_id", userId)
      .single();

    const gs = profile?.getting_started || {};
    if (gs.tutorial) return gs.tutorial.conversation_id || null; // already enrolled

    const conversationId = await createTutorialThread(supabase, userId);
    const now = new Date().toISOString();
    const progress = { ...newProgress(now), conversation_id: conversationId };
    /**
     * ⚠️ The product pull that starts at signup is marked running HERE, in the
     * same write, before the redirect. Marked from the pull itself, the first
     * read could beat it and offer a "Pull products" button for a pull already
     * under way. See claimLead.
     */
    if (pullingProducts) progress.done = { ...progress.done, site_scan: now };
    await supabase
      .from("user_profiles")
      .update({
        getting_started: {
          ...gs,
          tutorial: progress,
        },
      })
      .eq("user_id", userId);
    return conversationId;
  } catch (err) {
    console.warn("[tutorial] enrol failed:", err?.message);
    return null;
  }
}

/**
 * ⚠️ THE THREAD IS MADE HERE, BEFORE THE REDIRECT, SO THE FIRST PAGE IS THE
 * TUTORIAL. Left to the browser it was four round trips after the page loaded
 * (read progress, create, link, read again) before the intro could show. Same
 * row the conversations route makes for `tutorial: true`; a null id is fine, the
 * browser still creates one (useTutorialConversation).
 */
async function createTutorialThread(supabase, userId) {
  const { data, error } = await supabase
    .from("conversations")
    .insert({ user_id: userId, title: "Welcome tutorial", metadata: { welcome_tutorial: true } })
    .select("id")
    .single();
  if (error) console.warn("[tutorial] thread create failed:", error.message);
  return data?.id || null;
}
