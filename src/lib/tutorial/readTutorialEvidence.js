/**
 * Has the owner done each tutorial task? Read off the rows the work itself
 * writes, never off a click.
 *
 * ⚠️ ONLY WORK NEWER THAN THE TUTORIAL'S START COUNTS. Every check is
 * `created_at >= since`, so an account that already had a campaign before the
 * tutorial still has to build one in it, and a reset tutorial starts clean.
 *
 *   - ad: a Blot reply carrying `generated_images` (what chat writes when it
 *     finishes an ad, see chat_messages.metadata)
 *   - analysis: a campaign_health_scores row (analyzeCampaign writes one per read)
 *   - campaign: a blot_authored campaign_plans row (the build writes it; a
 *     `meta_inferred` plan is the retrofit of a Meta campaign, not a build)
 *
 * `hasAgent` is not scoped to the tutorial: it answers "is anything being
 * watched every morning", for the tips checklist.
 *
 * ⚠️ IT NEVER THROWS. A failed read is "not yet", which keeps a task open rather
 * than breaking the tutorial's status.
 */
export async function readTutorialEvidence(supabase, userId, since) {
  const after = since || new Date(0).toISOString();
  const exists = async (query) => {
    try {
      const { data } = await query.limit(1);
      return Array.isArray(data) && data.length > 0;
    } catch {
      return false;
    }
  };

  const [adMade, analysisDone, campaignBuilt, hasAgent] = await Promise.all([
    exists(
      supabase
        .from("chat_messages")
        .select("id, conversations!inner(user_id)")
        .eq("conversations.user_id", userId)
        .eq("role", "assistant")
        .not("metadata->generated_images", "is", null)
        .gte("created_at", after),
    ),
    exists(supabase.from("campaign_health_scores").select("id").eq("user_id", userId).gte("created_at", after)),
    exists(
      supabase.from("campaign_plans").select("id").eq("user_id", userId).eq("source", "blot_authored").gte("created_at", after),
    ),
    exists(supabase.from("campaign_schedules").select("id").eq("user_id", userId).eq("is_active", true)),
  ]);

  return { adMade, analysisDone, campaignBuilt, hasAgent };
}
