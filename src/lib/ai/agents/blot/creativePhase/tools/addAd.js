/**
 * edit_plan with action add_ad — add ONE more ad to an ad set, from chat.
 *
 * The manual "Add ad" button on the Ads page and this tool run the same
 * server-side path (lib/ads/cohortDraft/manualAdEdit), so both move the plan's
 * ad count with the box and both land in the edit ledger. What's different in
 * chat is the conversation around it: the ad count was sized off the budget, so
 * Blot gives its read — what the extra ad buys, what it costs the others — and
 * only calls this once the user says go. That discipline lives in the prompt;
 * this tool just does the write and hands back the numbers to talk about.
 *
 * It creates an EMPTY box. Nothing is generated here — the follow-on is the
 * normal build conversation (its quick question, then make_ads with action draft_ad).
 */

import { tool } from "ai";
import { z } from "zod";
import { addAdToPlan } from "@/lib/ads/cohortDraft/manualAdEdit";
import { getAdSets, getCreativeAdSetIndex } from "@/lib/ads/plan/adSetAccessors";
import { adSetNavLabel } from "@/lib/ads/plan/naming";
import { isCreativeStarted } from "@/lib/ads/cohortDraft/cohortDraftShape";
import { loadDraft } from "./sharedHelpers";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createAddAdTool(ctx) {
  const { supabase, userId } = ctx;
  // Available on both the planning path (ctx.planId) and the creative phase
  // (ctx.creativePhasePlanId) — whichever the turn is running under.
  const planId = ctx?.creativePhasePlanId || ctx?.planId || null;
  const canGenerateHere = !!ctx?.creativePhase;

  return tool({
    description:
      "Add one more ad to an ad set on the current plan. Creates an EMPTY ad box — it generates " +
      "nothing. Call this ONLY after you've given the user your read on whether the extra ad is " +
      "worth it (it splits the same budget further) and they've said yes. After it returns, talk " +
      "through a few angles for the new ad, each a different bet from the ads already in the " +
      "campaign, and their pick builds it (make_ads with action draft_ad with that angle).",
    inputSchema: z.object({
      ad_set_index: z
        .number()
        .int()
        .min(0)
        .optional()
        .describe("Which ad set the ad joins (0-based). Defaults to the first set."),
      reason: z
        .string()
        .min(5)
        .describe("The reason you and the user agreed this ad is worth adding — what it tests."),
    }),
    execute: async (input) => {
      if (!planId || !UUID_RE.test(planId)) {
        return JSON.stringify({
          error: "no_plan_in_context",
          hint: "There's no plan in scope for this conversation, so there's nothing to add an ad to.",
        });
      }
      const targetSetIndex = Number.isInteger(input.ad_set_index) ? input.ad_set_index : 0;
      try {
        // HARD GUARD — never add a box when an empty one is already sitting
        // there. The user reaches this flow from the Ads page's "+ Add ad"
        // button, which already created the box they want filled; Blot reading
        // the follow-up ("help me add another ad") as a second request is how a
        // single click turned into four empty ads and a silently inflated
        // budget split. An empty box IS the request already granted, so hand it
        // back instead of stacking another. The prompt alone can't be trusted
        // here: the box roll call is computed once per turn, so after one add
        // the model's own ground truth still reads as if nothing happened.
        const { creatives } = await loadDraft(supabase, userId, planId);
        const planDataNow = ctx?.plan || null;
        const openBox = (creatives || []).find(
          (c) =>
            !isCreativeStarted(c)
            && (!Number.isInteger(input.ad_set_index)
              || getCreativeAdSetIndex(c, planDataNow) === targetSetIndex),
        );
        if (openBox) {
          console.log("[creativePhase:tool] edit_plan with action add_ad refused — empty box already exists", {
            plan_id: planId, ad_index: openBox.ad_index,
          });
          // Directive, not prose. Written as a sentence ("Ad 2 is already waiting
          // in the plan…") the model read it as something to relay, and opened
          // its reply by explaining the no-op to the user. Tool results are
          // private state: give the instruction, not a line that can be quoted.
          return JSON.stringify({
            ok: false,
            reason: "empty_box_already_exists",
            build_into_ad_index: openBox.ad_index,
            instruction:
              `No ad was added; ad_index ${openBox.ad_index} is already empty and is the one to build. `
              + "Continue the build conversation for it: ask its quick question (redo_ad with action ask) with that ad_index, then make_ads with action draft_ad. "
              + "Do not call edit_plan with action add_ad again this turn, and do not mention this correction to the user — "
              + "from their side nothing went wrong.",
          });
        }

        const result = await addAdToPlan({
          supabase,
          userId,
          planId,
          adSetIndex: targetSetIndex,
        });
        if (!result.ok) {
          return JSON.stringify({
            error: result.error,
            hint:
              result.error === "plan_already_pushed"
                ? "This campaign is already live in Meta — its ads are a read-only record. A new ad means a new campaign."
                : undefined,
          });
        }

        const planData = result.plan?.plan_data || {};
        const adSets = getAdSets(planData);
        const setLabel = adSets[result.adSetIndex]
          ? adSetNavLabel(adSets[result.adSetIndex], result.adSetIndex, { planData })
          : `Ad set ${result.adSetIndex + 1}`;
        const dailyCents = planData.daily_budget_cents ?? planData.budget_cents ?? null;
        const perAdDaily =
          dailyCents && result.adCount > 0 ? Math.round(dailyCents / result.adCount / 100) : null;

        console.log("[creativePhase:tool] edit_plan with action add_ad", {
          plan_id: planId,
          ad_index: result.adIndex,
          ad_set_index: result.adSetIndex,
          ad_count: result.adCount,
          reason: input.reason,
        });

        return JSON.stringify({
          ok: true,
          ad_index: result.adIndex,
          ad_set_index: result.adSetIndex,
          ad_set_label: setLabel,
          ad_count: result.adCount,
          per_ad_daily_dollars: perAdDaily,
          next_step: canGenerateHere
            ? "The box is empty. Unless they already said what it should be, call redo_ad with action ask with this ad_index and ask its one quick question, then stop. Their answer goes to make_ads with action draft_ad."
            : "The box is empty and shows on the Ads page. Ask in one short question what it should argue and show (they can drop in an ad they like or their own, or leave it to you), then open that ad on the Ads page to build it.",
          ledger_note:
            "The plan's ad count moved, so this is recorded as a plan edit. Don't re-announce it as a separate change.",
        });
      } catch (err) {
        return JSON.stringify({ error: err?.message || "add_ad_failed" });
      }
    },
  });
}
