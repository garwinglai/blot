/**
 * Write a campaign notification that must exist at most once, and say whether this
 * caller is the one that owns it (and so sends the email).
 *
 * "Look, then insert" is not enough once a webhook can run the review check: three
 * ads approved together send three pings, plus the hourly backup, all looking at the
 * same moment, all seeing nothing, all inserting, all emailing. There is no unique
 * index to lean on, so every racer inserts, then reads who came first for this
 * (user, campaign, type). The earliest row wins; every other caller deletes its own
 * row and stays quiet. A read that fails counts as a win: one extra email beats
 * none.
 *
 * @returns {Promise<{ won: boolean, error?: string }>}
 */
export async function notifyOnce(supabase, row) {
  const { data: mine, error } = await supabase.from("notifications").insert(row).select("id").single();
  if (error || !mine?.id) return { won: false, error: error?.message || "insert failed" };

  const { data: first } = await supabase
    .from("notifications")
    .select("id")
    .eq("user_id", row.user_id)
    .eq("campaign_id", row.campaign_id)
    .eq("type", row.type)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true })
    .limit(1);

  const winner = first?.[0]?.id;
  if (winner && winner !== mine.id) {
    await supabase.from("notifications").delete().eq("id", mine.id);
    return { won: false };
  }
  return { won: true };
}

/** Whether this campaign already has a notification of this type. Tolerates duplicates. */
export async function alreadyNotified(supabase, userId, campaignId, type) {
  const { data } = await supabase
    .from("notifications")
    .select("id")
    .eq("user_id", userId)
    .eq("campaign_id", campaignId)
    .eq("type", type)
    .limit(1);
  return (data || []).length > 0;
}
