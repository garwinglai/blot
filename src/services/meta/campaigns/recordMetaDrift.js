/**
 * Write down that a campaign changed outside Blot.
 *
 * Blot records every move it makes and every move the owner approves. A change made
 * directly in Ads Manager left no trace at all, so the history read as if nothing had
 * happened between Blot's own entries — and the owner, looking at a campaign behaving
 * differently, had no way to see why from in here.
 *
 * ⚠️ THE ENTRY IS THE WHOLE POINT, NOT THE SYNC. `refreshMetaStatuses` already brings
 * the row into line; this is the half that says WHO. Written with `by: "meta"`, which
 * is what puts "Ads Manager" rather than "Blot" against it in the change history (see
 * lib/ads/plan/describeAuditEntry).
 *
 * Best-effort throughout. An imported campaign has no plan and therefore nowhere to
 * write, which is not an error, and a failed write must never cost the caller its
 * list of campaigns.
 */

import { appendAuditEntry } from "@/lib/ads/business/planAudit";

// What the owner sees. Past tense, no jargon, and each one says what Blot did about it
// so the entry does not read as a warning about something unresolved.
const STATUS_REASON = {
  paused: "This campaign was paused in Ads Manager. Blot has stopped reporting on it.",
  live: "This campaign was turned back on in Ads Manager.",
  completed: "This campaign was archived in Ads Manager.",
};

/**
 * @param {object} client - supabase client scoped to this user
 * @param {object} args
 * @param {string} args.userId
 * @param {object} args.change - one entry from refreshMetaStatuses' `changes`
 * @returns {Promise<{ recorded: number }>}
 */
export async function recordMetaDrift(client, { userId, change }) {
  if (!userId || !change?.id || (!change.status && !change.rename)) return { recorded: 0 };

  try {
    const { data: plan } = await client
      .from("campaign_plans")
      .select("id")
      .eq("user_id", userId)
      .eq("campaign_entity_id", change.id)
      .maybeSingle();
    // No plan means an imported campaign. There is nothing to be out of step with.
    if (!plan?.id) return { recorded: 0 };

    const base = {
      by: "meta",
      trigger: "meta_drift",
      action_type: "reconcile",
      entity_type: "campaign",
      entity_id: change.metaCampaignId || null,
    };

    let recorded = 0;
    if (change.status) {
      await appendAuditEntry(client, plan.id, {
        ...base,
        action: "status_changed_externally",
        reason: STATUS_REASON[change.status.to]
          || `This campaign changed to ${change.status.to} in Ads Manager.`,
      });
      recorded += 1;
    }
    if (change.rename) {
      await appendAuditEntry(client, plan.id, {
        ...base,
        action: "renamed_externally",
        reason: change.rename.from
          ? `Renamed in Ads Manager from "${change.rename.from}" to "${change.rename.to}".`
          : `Renamed in Ads Manager to "${change.rename.to}".`,
      });
      recorded += 1;
    }
    return { recorded };
  } catch (err) {
    console.warn("[recordMetaDrift] skipped:", err?.message);
    return { recorded: 0 };
  }
}
