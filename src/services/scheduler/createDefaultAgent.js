/**
 * Every new campaign gets a morning agent, created with its plan.
 *
 * ⚠️ THE SCHEDULER WAS BUILT AND THEN NOBODY EVER USED IT — zero schedules across 43 plans.
 * Creating one was a separate trip to Settings that nothing in the product ever asked for,
 * while the plan page promised "Checked every morning once live", which nothing performed.
 * This closes both halves: Blot makes the agent as part of building the plan, says so in its
 * reply, and the plan footer carries it where the owner can retime or stop it.
 *
 * ⚠️ CREATED PAUSED, AND THAT IS THE WHOLE TRICK. A fresh plan's campaign is `planning` — not
 * on Meta, with nothing to read — and `findWatchableCampaign` rightly refuses a campaign that
 * isn't live, so this cannot go through `POST /api/schedules` and must not weaken that route's
 * gate. Instead the row lands `is_active: false` carrying `paused_reason = campaign_not_live`,
 * which is the exact marker `syncAgentsToCampaignStatus` resumes on. Going live already calls
 * that (`/api/campaigns/[id]/status`, `go_live`), where `resumeAutoPaused` switches the agent
 * on and computes `next_run_at` from that moment. So there is no new activation path to keep
 * in step — and an agent the owner pauses BY HAND keeps a null reason and stays off through a
 * relaunch, which is the behaviour that rule was written to protect.
 *
 * ⚠️ BEST-EFFORT BY CONTRACT. The plan is expensive and is already saved by the time this
 * runs, so every failure returns a reason and nothing here throws. An owner with no agent has
 * lost a convenience; an owner with no plan has lost the work.
 */

import { isValidTimeZone } from "@/lib/scheduler/zone";
import {
  AUTO_PAUSED_REASON,
  DEFAULT_AGENT_CADENCE,
  DEFAULT_AGENT_HOUR,
  DEFAULT_AGENT_MINUTE,
  DEFAULT_AGENT_NAME,
} from "@/lib/scheduler/agentDefaults";

/**
 * @param {Object} args
 * @param {Object} args.supabase          authed client (RLS scopes the write)
 * @param {string} args.userId
 * @param {string} args.campaignEntityId  the `campaigns` row UUID the agent watches
 * @param {string|null} [args.timezone]   the browser's IANA zone, captured at build time
 * @returns {Promise<{created: boolean, schedule?: Object, reason?: string}>}
 */
export async function createDefaultAgent({ supabase, userId, campaignEntityId, timezone = null }) {
  if (!supabase || !userId || !campaignEntityId) return { created: false, reason: "missing_args" };

  try {
    // ⚠️ ONE AGENT PER CAMPAIGN FROM THIS PATH. A rebuilt or re-emitted plan reaches here
    // again (see `already_existed` in the build tool), and a second identical agent would
    // mean two reports every morning and two charges for them.
    const { data: existing, error: readErr } = await supabase
      .from("campaign_schedules")
      .select("id")
      .eq("user_id", userId)
      .eq("campaign_entity_id", campaignEntityId)
      .limit(1);
    if (readErr) return { created: false, reason: readErr.message };
    if (existing?.length) return { created: false, reason: "already_exists" };

    const { data, error } = await supabase
      .from("campaign_schedules")
      .insert({
        user_id: userId,
        campaign_entity_id: campaignEntityId,
        name: DEFAULT_AGENT_NAME,
        cadence: DEFAULT_AGENT_CADENCE,
        hour: DEFAULT_AGENT_HOUR,
        minute: DEFAULT_AGENT_MINUTE,
        timezone: resolveZone(timezone),
        notify_in_app: true,
        notify_email: true,
        // Off until the campaign is live, and marked with the reason that brings it back.
        is_active: false,
        paused_reason: AUTO_PAUSED_REASON,
        // ⚠️ NULL, NOT A COMPUTED INSTANT. `next_run_at` is the only column the sweep reads,
        // so a value here would have the agent fire on a campaign that has never launched.
        next_run_at: null,
      })
      .select("*, campaigns!campaign_entity_id (id, name, status)")
      .single();

    if (error) return { created: false, reason: error.message };
    return { created: true, schedule: data };
  } catch (err) {
    return { created: false, reason: err?.message || "unknown" };
  }
}

/**
 * ⚠️ UTC IS A FALLBACK, NOT A GUESS AT THEIR ZONE. Storing a zone we cannot verify is how a
 * report arrives at the wrong hour forever without anyone filing it as a bug. The reason it is
 * acceptable HERE and nowhere else: this agent's time is rendered back to the owner with its
 * city on the plan footer and in the edit modal, so a wrong zone is visible and one click from
 * fixed — unlike a zone chosen silently on a server that the owner never sees.
 */
function resolveZone(timezone) {
  return isValidTimeZone(timezone) ? timezone : "UTC";
}
