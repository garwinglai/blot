/**
 * notifyActivation — one-time onboarding nudge for a user who has live Meta
 * campaigns synced into Blot but has never engaged (no campaign_plans row yet).
 *
 * The goal is activation: get them to run their first analysis, which bootstraps
 * the living document for that account. A POINTER, not an alarm — it points at one
 * of their live campaigns so a single click lands on the campaign panel where
 * Analyze lives.
 *
 * Fire-once: deduped against ANY prior activation notification for the user, so it
 * never nags. The condition self-clears the moment they create or analyze anything
 * (a campaign_plans row appears). Best-effort: an insert failure logs and returns
 * { created: 0 } — the sync pipeline must never break on this nudge.
 *
 * Runs at the end of the daily sync pipeline, after campaigns are synced fresh.
 */

export async function maybeNudgeActivation(adminClient, userId) {
  if (!userId) return { created: 0 };

  // Already engaged? Any plan row (Blot-built or meta_inferred) means they've used
  // Blot — nothing to activate. Cheapest check, short-circuits the common case.
  const { data: plans } = await adminClient
    .from("campaign_plans").select("id").eq("user_id", userId).limit(1);
  if (plans?.length) return { created: 0 };

  // Fire-once: skip if we've ever nudged this user.
  const { data: prior } = await adminClient
    .from("notifications").select("id").eq("user_id", userId).eq("type", "activation").limit(1);
  if (prior?.length) return { created: 0 };

  // Live imported campaigns — nothing running, nothing to nudge about. One query
  // gives the count (for the copy) and the first row (the click pointer).
  const { data: live, count } = await adminClient
    .from("campaigns")
    .select("meta_campaign_id, name", { count: "exact" })
    .eq("user_id", userId)
    .eq("source", "imported")
    .eq("status", "live")
    .limit(5);
  if (!count) return { created: 0 };

  const pointer = (live && live[0]) || null;
  const title = count === 1
    ? "You have a campaign Blot hasn't analyzed"
    : `You have ${count} campaigns Blot hasn't analyzed`;
  const body = count === 1
    ? "There's a campaign running on Meta that Blot hasn't looked at yet. Open it and run the analysis — Blot will find what to fix and what to scale."
    : `You have ${count} campaigns running on Meta that Blot hasn't looked at yet. Open one and run the analysis — Blot will find what to fix and what to scale.`;

  const { error } = await adminClient.from("notifications").insert({
    user_id: userId,
    campaign_id: pointer?.meta_campaign_id || null, // click lands on this campaign, where Analyze lives
    type: "activation",
    title,
    body,
    is_critical: false, // a pointer, dismissible — never a hard block
    metadata: { live_imported_count: count },
  });
  if (error) {
    console.warn("[cron] activation nudge insert failed:", error.message);
    return { created: 0, error: error.message };
  }
  return { created: 1 };
}
