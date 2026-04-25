/**
 * ask_campaign_for_action tool — Phase 4I.4.
 *
 * When the user asks to take an action on a campaign (pause / scale / resume /
 * duplicate / archive) but NO campaign is in context — e.g., they're on the
 * home screen and say "pause my campaign" — this tool surfaces a campaign
 * picker. The user taps a campaign; the next turn carries that campaign's
 * context so the real action tool (pause_entity, scale_budget, etc.) fires.
 *
 * Only registered when hasCampaignContext is FALSE. When a campaign panel is
 * already open, the real action tools are already available and this tool
 * would be redundant.
 */

import { tool } from "ai";
import { z } from "zod";

const ACTION_INTENTS = ["pause", "resume", "scale", "duplicate", "archive"];

const INTENT_DEFAULT_QUESTION = {
  pause: "Which campaign do you want to pause?",
  resume: "Which campaign do you want to resume?",
  scale: "Which campaign's budget do you want to change?",
  duplicate: "Which campaign do you want to duplicate?",
  archive: "Which campaign do you want to archive?",
};

export function createAskCampaignForActionTool(context) {
  const { supabase, userId } = context || {};

  return tool({
    description:
      "Call this when the user asks to take an action (pause, resume, scale, duplicate, archive) on " +
      "a campaign but no specific campaign is in context. Surfaces a campaign picker; the user taps " +
      "their choice; the next turn carries that campaign's context so the actual action tool fires. " +
      "Do NOT call when a campaign is already open — the action tools are directly available then.",
    inputSchema: z.object({
      intent: z
        .enum(ACTION_INTENTS)
        .describe("What the user wants to do once they pick a campaign"),
      question: z
        .string()
        .min(1)
        .optional()
        .describe(
          "Optional short prompt shown above the picker. Omit to use the default for the intent."
        ),
    }),
    execute: async ({ intent, question }) => {
      if (!supabase || !userId) {
        return JSON.stringify({
          error: "Campaign picker is unavailable right now.",
        });
      }

      try {
        // Only surface campaigns the user can actually act on — must have
        // a Meta ID (the action tools call Meta's API) and be in a
        // currently-operable status.
        const { data: rows, error } = await supabase
          .from("campaigns")
          .select("name, status, meta_campaign_id, updated_at")
          .eq("user_id", userId)
          .in("status", ["live", "paused"])
          .not("meta_campaign_id", "is", null)
          .order("updated_at", { ascending: false });

        if (error) {
          console.error("[askCampaignForAction] query failed:", error.message);
          return JSON.stringify({
            error: "Couldn't load your campaigns. Try again in a moment.",
          });
        }

        if (!rows?.length) {
          return JSON.stringify({
            error:
              "You don't have any live or paused campaigns to act on. Launch a campaign first.",
          });
        }

        // Map DB status -> CampaignSelectionChoice display status
        const campaigns = rows.map((c) => ({
          id: c.meta_campaign_id,
          name: c.name,
          status: c.status === "live" ? "ACTIVE" : "PAUSED",
        }));

        return JSON.stringify({
          prompt_for_choice: "campaign_selection",
          campaigns,
          display_text: question || INTENT_DEFAULT_QUESTION[intent],
          intent,
        });
      } catch (err) {
        console.error("[askCampaignForAction] error:", err?.message);
        return JSON.stringify({
          error: err?.message || "Failed to load campaigns",
        });
      }
    },
  });
}
