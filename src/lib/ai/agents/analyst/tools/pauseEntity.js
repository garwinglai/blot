/**
 * pause_entity tool — Phase 4E.
 *
 * Surfaces a HITL ApprovalCard for pausing a campaign, ad set, or ad on Meta.
 * Execution happens only after the user clicks Approve on the card; the tool
 * itself never mutates Meta.
 *
 * Phase 4I.1: adds a learning-phase warning. If the entity is still in Meta's
 * learning phase, pausing + resuming later restarts the learning period — a
 * real, Meta-documented consequence the user should know before pausing.
 *
 * Per the no-hard-blocks rule, this tool never errors for policy reasons —
 * it only errors for genuinely impossible inputs (missing auth, malformed ID).
 */

import { tool } from "ai";
import { z } from "zod";

const ENTITY_TYPES = ["campaign", "adset", "ad"];
const LEARNING_LOOKBACK_DAYS = 5;

export function createPauseEntityTool(context) {
  const { hasCampaignContext, supabase, userId } = context || {};

  return tool({
    description:
      "Pause a campaign, ad set, or ad on Meta. Call this whenever the user says pause, stop, turn off, " +
      "or kill — also when performance analysis clearly warrants it. When the user specifies a duration " +
      "(e.g. 'pause for 10 days', 'pause until next Monday'), pass resume_after_days so Blot surfaces a " +
      "resume recommendation when the window elapses. Surfaces a HITL approval card; nothing hits Meta " +
      "until the user approves.",
    inputSchema: z.object({
      entity_type: z.enum(ENTITY_TYPES).describe("What to pause: campaign, adset, or ad"),
      entity_id: z.string().describe("Meta ID of the entity"),
      entity_name: z.string().describe("Human-readable name shown on the approval card"),
      reason: z.string().min(10).describe("Strategic reason with specific numbers (e.g., 'CPA $45 vs $20 target, 0 conversions in 5 days')"),
      resume_after_days: z
        .number()
        .int()
        .min(1)
        .max(365)
        .optional()
        .describe("If the user specified a pause duration, days from now when Blot should remind them to resume. Only set for campaign-level pauses — not supported on ad sets or ads."),
    }),
    execute: async ({ entity_type, entity_id, entity_name, reason, resume_after_days }) => {
      if (!hasCampaignContext) {
        return JSON.stringify({
          error: "Open a campaign panel first — pause requires an active campaign in context.",
        });
      }

      const warnings = [];

      // Learning-phase check — user-specific, Meta-documented.
      // Only fires when we actually see LEARNING / LEARNING_LIMITED in the
      // trailing metrics. No hedging if data is missing.
      if (supabase && userId) {
        try {
          const since = new Date(Date.now() - LEARNING_LOOKBACK_DAYS * 86400000)
            .toISOString()
            .split("T")[0];
          const { data: rows } = await supabase
            .from("campaign_metrics_daily")
            .select("effective_status")
            .eq("user_id", userId)
            .eq("entity_type", entity_type)
            .eq("entity_id", entity_id)
            .gte("date", since);

          const inLearning = (rows || []).some((r) =>
            r.effective_status
            && ["LEARNING", "LEARNING_LIMITED"].includes(String(r.effective_status).toUpperCase())
          );

          if (inLearning) {
            warnings.push({
              headline: `This ${entity_type} is still in Meta's learning phase.`,
              text: `Pausing now stops the learning process. When you resume, Meta restarts learning from scratch — expect 3–5 days of higher, volatile CPA before it re-stabilizes. If the pause is short (under a day or two) the impact is smaller, but any pause interrupts the cycle.`,
              source: "meta_documented",
              sources_cited: ["Meta Help Center"],
            });
          }
        } catch (err) {
          console.warn("[pauseEntity] learning-phase check failed:", err.message);
        }
      }

      // Timed-pause: only supported on campaigns — ad-set / ad level paused-
      // resume scheduling isn't wired into the execute route. The AI is also
      // instructed in the description above.
      const timedResume =
        entity_type === "campaign" && Number.isInteger(resume_after_days) && resume_after_days > 0
          ? {
            resume_at: new Date(Date.now() + resume_after_days * 86400 * 1000).toISOString(),
            resume_after_days,
            resume_reason: reason,
          }
          : null;

      const pendingAction = {
        action: "campaign_action",
        payload: {
          action_type: "pause",
          entity_type,
          entity_id,
          entity_name,
          reason,
          warnings,
          is_proactive: false,
          ...(timedResume && {
            resume_at: timedResume.resume_at,
            resume_after_days: timedResume.resume_after_days,
            resume_reason: timedResume.resume_reason,
          }),
        },
        reason,
      };

      return JSON.stringify({ pending_action: pendingAction });
    },
  });
}
