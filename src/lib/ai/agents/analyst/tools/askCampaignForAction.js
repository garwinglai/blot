/**
 * read_campaign with action pick tool — Phase 4I.4.
 *
 * When the user asks to take an action on a campaign (pause / scale / resume /
 * duplicate / archive) but NO campaign is in context — e.g., they're on the
 * home screen and say "pause my campaign" — this tool surfaces a campaign
 * picker. The user taps a campaign; the next turn carries that campaign's
 * context so the real action tool (change_campaign with action pause, change_campaign with action scale, etc.) fires.
 *
 * ⚠️ IT ALSO OWNS "ANALYZE MY CAMPAIGN", WITH NO INTENT. Chat used to run the
 * whole report itself: the owner asked a casual question, waited in silence
 * through a fetch, a page scrape and an Opus read, and got back a link to the
 * place the answer actually lives. Two doors to one analysis, and the worse door
 * spent their credits without them ever pressing anything. Now the picker opens
 * the campaign's panel and Blot points at the Analyze button, so running it stays
 * the owner's decision and the result appears where it belongs.
 *
 * Only registered when hasCampaignContext is FALSE. When a campaign panel is
 * already open, the real action tools are already available and this tool
 * would be redundant.
 */

import { tool } from "ai";
import { z } from "zod";

const ACTION_INTENTS = ["pause", "resume", "scale", "duplicate", "archive"];

/** Shown when the owner wants to LOOK at a campaign rather than change one. */
const VIEW_QUESTION = "Which campaign do you want me to look at?";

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
      "Surfaces a campaign picker when no specific campaign is in context. Two uses. (1) With an " +
      "`intent`: the user asked to pause, resume, scale, duplicate or archive a campaign — they tap " +
      "their choice and the next turn fires the real action tool. (2) With NO `intent`: the user " +
      "asked you to ANALYZE a campaign, or how one is doing, or whether to scale or kill it — they " +
      "tap their choice, the campaign's panel opens, and they run the analysis from its Analyze " +
      "button. This is the ONLY way to analyze a campaign; never try to produce the analysis " +
      "yourself from metrics in chat. Do NOT call when a campaign is already open. " +
      "It reads their ad account, so call it before ever telling them they have no campaigns: only its result can say that. " +
      "Paused, finished and not-yet-live campaigns can all be analyzed, so never narrow the question to what is running.",
    inputSchema: z.object({
      intent: z
        .enum(ACTION_INTENTS)
        .optional()
        .describe("What the user wants to do once they pick a campaign. OMIT for analyze/review — that opens the campaign's report panel instead of firing an action."),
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
          display_text: question || INTENT_DEFAULT_QUESTION[intent] || VIEW_QUESTION,
          // Absent for the analyze case ON PURPOSE: the client branches on it, and
          // no intent is what opens the panel instead of firing an action tool.
          ...(intent ? { intent } : {}),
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
