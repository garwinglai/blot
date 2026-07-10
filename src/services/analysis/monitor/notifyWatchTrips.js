/**
 * notifyWatchTrips — turn tripped watch conditions into POINTER notifications (P8).
 *
 * A notification is a pointer, never an action button (the safety rule): it says
 * what Blot noticed and points the user at the campaign, where they hit Analyze
 * for the real read. Deduped against still-unread plan_watch notifications for the
 * same (plan, trigger) so a condition that stays tripped day after day nags once,
 * not daily. Email is gated on the user's performance_alerts preference.
 *
 * Best-effort: an insert failure logs and returns { created: 0 } — the monitor
 * sweep must never break on one plan's notification.
 */
import { maybeSendAlert } from "@/services/email/campaignAlerts";

// Short, plain headlines per trigger — no jargon, no dollar figures (those live in
// the body). The body carries the deterministic "why" + the pre-committed decision.
const TITLES = {
  break_even: "Cost per sale is above your break-even",
  cost_per_result: "Cost per result is climbing",
  learning_exit: "Still in Meta's learning phase",
  no_conversions: "Spending with no conversions yet",
  weekly_volume: "Results are running under pace",
  fatigue: "Your audience may be fatiguing",
  dormant: "Your campaign stopped delivering",
  deadline_approaching: "Your campaign is ending soon",
  budget_pace: "Spending is ahead of plan",
  metric_anomaly: "Cost per result just spiked",
};

// Which email preference each watch trip dispatches under. A deadline is an
// action recommendation (extend / let-run); everything else is a performance
// alert. Preserves the categories the retired deadline cron used so a user's
// existing email settings keep working.
const EMAIL_PREF = {
  deadline_approaching: "action_recommendations",
};
const DEFAULT_EMAIL_PREF = "performance_alerts";

// Notifications are for SEVERE warnings only — an unambiguous "you're wasting
// money" the user needs to see even when they're not looking. Everything else
// (cost drift, frequency, volume, learning phase, deadline, pacing) is a
// strategic judgment that belongs in the analysis the user opens, not a bell.
// Those conditions still EVALUATE (they seed living_state prose) — they just
// don't notify. See BLOT-NOTIFICATIONS-CUT.md.
const NOTIFIABLE_TRIGGERS = new Set(["dormant", "no_conversions"]);

// The notification HEADLINE (the alert). The campaign name is no longer prefixed
// here — it rides in metadata.campaign_name so the bell renders it as a subtitle,
// consistent across every producer.
export function titleFor(trip) {
  return TITLES[trip.key] || "Blot flagged your campaign";
}

// The message is a full sentence ending in a period; the decision is the
// pre-committed next step, authored lowercase. Capitalize it so the body reads as
// two clean sentences ("No delivery in 3 days. Check the budget…") instead of a
// broken run-on.
export function bodyFor(trip) {
  const decision = trip.decision
    ? trip.decision.charAt(0).toUpperCase() + trip.decision.slice(1)
    : "";
  return `${trip.message} ${decision}`.trim();
}

/**
 * @param {Object} adminClient
 * @param {{ userId: string, planId: string, campaignId: string, campaignName?: string|null, trips: Array }} args
 * @returns {Promise<{ created: number, error?: string }>}
 */
export async function notifyWatchTrips(adminClient, { userId, planId, campaignId, campaignName = null, trips }) {
  if (!Array.isArray(trips) || trips.length === 0) return { created: 0 };

  // Only severe conditions notify. The rest evaluated (for living_state prose)
  // but never ring the bell.
  trips = trips.filter((t) => NOTIFIABLE_TRIGGERS.has(t.key));
  if (trips.length === 0) return { created: 0 };

  // Dedup against still-unread plan_watch notifications for THIS campaign, keyed
  // by trigger. A read/dismissed one is allowed to re-surface (the user cleared it).
  const { data: existing } = await adminClient
    .from("notifications")
    .select("metadata")
    .eq("user_id", userId)
    .eq("campaign_id", campaignId)
    .eq("type", "plan_watch")
    .eq("is_read", false);
  const seen = new Set((existing || []).map((n) => n?.metadata?.trigger_key).filter(Boolean));

  const fresh = trips.filter((t) => !seen.has(t.key));
  if (fresh.length === 0) return { created: 0 };

  const rows = fresh.map((t) => ({
    user_id: userId,
    campaign_id: campaignId, // the pointer — clicking opens the campaign, where Analyze lives
    type: "plan_watch",
    title: titleFor(t),
    body: bodyFor(t),
    is_critical: false, // a pointer, dismissible — never a hard block
    // observed = the value that tripped the condition, so a chat opened from this
    // notification can ground on the exact figure, not just the prose body.
    metadata: { plan_id: planId, trigger_key: t.key, observed: t.observed ?? null, campaign_name: campaignName || null },
  }));

  const { error } = await adminClient.from("notifications").insert(rows);
  if (error) {
    console.warn("[monitor] notification insert failed:", error.message);
    return { created: 0, error: error.message };
  }

  // Email dispatch — gated per-trip on the matching email preference (a deadline
  // is an action recommendation, the rest are performance alerts). Best-effort + parallel.
  await Promise.all(
    fresh.map((t) =>
      maybeSendAlert(adminClient, userId, EMAIL_PREF[t.key] || DEFAULT_EMAIL_PREF, {
        title: campaignName ? `${campaignName}: ${titleFor(t)}` : titleFor(t),
        body: bodyFor(t),
        campaignName,
      }).catch((err) => console.warn("[monitor] email alert failed:", err.message)),
    ),
  );

  return { created: rows.length };
}
