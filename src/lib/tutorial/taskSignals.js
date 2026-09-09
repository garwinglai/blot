/**
 * The three activation signals, and the server-side way to record one.
 *
 * ⚠️ THESE ARE WRITTEN FOR EVERY ACCOUNT, ENROLLED IN THE TUTORIAL OR NOT. They
 * are milestones about the product, not about the walkthrough — the tutorial's
 * dock is simply the first surface that reads them. Gating the write on enrolment
 * would make an account's history depend on when it signed up.
 *
 * ⚠️ RECORD IT WHERE THE WORK HAPPENS, NOT WHERE IT WAS ASKED FOR. `ad_copied`
 * and the Plan tab's `campaign_analyzed` are stamped from the client because the
 * evidence IS a client event (an image in a send, a button press). An analysis
 * run through chat is not: it happens inside a tool on the server, and there was
 * no client moment to hang it on — so it recorded nothing at all, and the item
 * stayed unticked through a reload, forever.
 */

export const TASK_KEYS = new Set(["ad_copied", "first_campaign_created", "campaign_analyzed"]);

/**
 * Record an activation signal on `user_profiles.getting_started`.
 *
 * ⚠️ READ-MODIFY-WRITE ON A JSONB COLUMN, so it must never widen its blast
 * radius. It merges one key into whatever is already there and writes the whole
 * object back — `getting_started` also holds the tutorial's own progress, so
 * anything this drops is a walkthrough somebody has to redo.
 *
 * ⚠️ IT NEVER THROWS. Every caller is in the middle of doing the thing the owner
 * actually asked for. A checkbox that fails to tick is worth a warning in the
 * log; it is not worth failing an analysis over.
 *
 * @param {object} supabase Request-scoped client (RLS applies).
 * @param {string} userId
 * @param {string} task One of TASK_KEYS.
 * @returns {Promise<boolean>} whether the write landed.
 */
export async function markTutorialTask(supabase, userId, task) {
  if (!supabase || !userId || !TASK_KEYS.has(task)) return false;
  try {
    const { data: profile } = await supabase
      .from("user_profiles")
      .select("getting_started")
      .eq("user_id", userId)
      .single();

    const gs = profile?.getting_started || {};
    // Already recorded — skip the write rather than rewriting the whole column.
    if (gs[task]) return true;

    const { error } = await supabase
      .from("user_profiles")
      .update({ getting_started: { ...gs, [task]: true } })
      .eq("user_id", userId);

    if (error) {
      console.warn(`[tutorial] could not record ${task}:`, error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn(`[tutorial] could not record ${task}:`, err?.message);
    return false;
  }
}
