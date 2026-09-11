/**
 * set_campaign_goal — what this campaign is FOR, decided before anything is priced.
 *
 * ## ⚠️ THE OBJECTIVE WAS NEVER A DECISION. IT WAS A DEFAULT NOBODY SAW.
 *
 * `consult_budget_assessment` takes an objective and falls back to SALES. So the first
 * time an owner said "go ahead and build it", Blot priced a purchase campaign, quoted a
 * break-even against a purchase, and sized a budget to buy fifty purchases a week —
 * without one word having been exchanged about what the campaign was supposed to do.
 *
 * Live 2026-09-11, conversation fe21f5f8: four turns and three different budget numbers
 * later the owner typed "yes leads campaign", and every figure quoted up to that point
 * had been for the wrong campaign. The owner's note afterwards: "Assumed sales campaign
 * before ever talking about it... when blot sees the product and business, it should
 * recommend a campaign for the user to confirm instead of jumping straight to a campaign
 * objective then basing numbers off that."
 *
 * ## Why a recommendation and not a question
 *
 * Asking "what do you want this campaign to do?" cold is a form field. The avatar is
 * time-poor, not skill-poor, and they are paying for judgment. So Blot reads how the
 * business actually converts and RECOMMENDS one, with the tradeoff named, and the owner
 * confirms or moves it. That is the same shape as the diagnosis: give first, ask once.
 *
 * ## ⚠️ IT DELIBERATELY PRICES NOTHING
 *
 * This tool records a decision. It does not compute a budget, a break-even or a
 * projection, because every one of those is priced FOR an objective and running them
 * here would rebuild the exact bug this beat exists to end. The budget beat comes next
 * and it comes after this is settled.
 */

import { tool } from "ai";
import { z } from "zod";

import { persistStrategyField } from "@/lib/ads/strategy/persistStrategy";
import { SOURCE, STATUS, normalizeObjective } from "@/lib/ads/strategy/strategyShape";
import { ownerWords, ownerReallySaid, ownerJustAffirmed, ownerAnsweredAQuestion } from "./ownerQuote";

const OBJECTIVES = ["SALES", "LEADS", "TRAFFIC", "AWARENESS", "ENGAGEMENT"];

export function createSetCampaignGoalTool(context) {
  const { supabase, userId, conversationId, conversation } = context;

  return tool({
    description:
      "Record what this campaign is FOR, once the user has confirmed it. Call this on the turn they "
      + "answer your recommendation — not before. Recommend an objective first, in chat, grounded in how "
      + "this business actually converts, and name what they give up by choosing it. Then call this with "
      + "what they settled on. Nothing is priced until this is recorded: budgets, break-even and "
      + "projections are all computed FOR an objective, so running them first prices the wrong campaign.",
    inputSchema: z.object({
      objective: z.enum(OBJECTIVES)
        .describe("What this campaign optimizes for, as the user settled it. SALES = a purchase on their site. LEADS = contact details, in an instant form or on their site. TRAFFIC = clicks to a page, judged on cost per visit. AWARENESS = reach and memorability, no conversion. ENGAGEMENT = reactions on the ad itself."),
      origin: z.enum(["owner_stated", "owner_agreed", "owner_corrected"])
        .describe("How this was decided. 'owner_stated' = they named it in their FIRST message about this campaign, before you recommended anything at all. 'owner_agreed' = they took the objective you recommended. 'owner_corrected' = you recommended one and they chose a DIFFERENT one. ⚠️ If you recommended anything, 'owner_stated' is wrong even when their reply names an objective outright — live 2026-09-11 Blot recommended Sales, the owner replied \"lets do leads\", and it was recorded as owner_stated, so the record claims they decided unprompted when they had actually overridden a recommendation."),
      /**
       * ⚠️ THE TRADEOFF IS REQUIRED, AND THAT IS THE POINT OF THE BEAT.
       *
       * An objective chosen with no stated cost is an order taken, not advice given. The
       * owner is paying for the sentence that says what this choice gives up — leads are
       * cheaper to buy and worth nothing without a close rate; sales need a pixel that
       * reports one and a budget that can feed it. Recording it means the next campaign
       * can be compared against the reasoning, not just the result.
       */
      why: z.string().min(20)
        .describe("One or two plain sentences: why this objective fits how THIS business makes money, and what it costs them versus the obvious alternative. No numbers — nothing is priced yet. Never generic: 'leads are cheaper' is true of every business and says nothing about this one."),
      owner_said: z.string().optional()
        .describe("What the user actually typed, VERBATIM, in the reply you are acting on. This is checked against the transcript — OMIT it rather than approximating when they simply answered your question."),
    }),
    execute: async ({ objective, origin, why, owner_said }) => {
      if (!supabase || !userId) return JSON.stringify({ error: "Authentication required" });
      if (!conversationId) return JSON.stringify({ error: "No conversation in scope." });

      const productId = conversation?.metadata?.active_product_id || null;
      if (!productId) {
        return JSON.stringify({
          error: "no_product",
          say: "There is no product in scope yet, so there is nothing to set a goal for. Ask which product this campaign is for first.",
        });
      }

      /**
       * ⚠️ THE SAME TRANSCRIPT GATE THE DIAGNOSIS CONFIRM USES, FOR THE SAME REASON.
       * confirm_ad_scenes has a documented failure where the model announces an approval
       * in prose and the approval never happened; the dogfood run above ended with Blot
       * saying "I've confirmed the shots" over two scenes whose approved_at was null. A
       * goal is a decision the whole plan is priced against, so it may not be recorded
       * from a conversation the owner was not part of.
       */
      const said = ownerWords(context.history);
      const claimsAQuote = typeof owner_said === "string" && owner_said.trim().length > 0;
      if (claimsAQuote && !ownerReallySaid(said, owner_said)) {
        return JSON.stringify({
          error: "not_in_transcript",
          quoted: owner_said,
          say: "That quote is not in what the user actually typed. Re-read their last message and pass their real words, or pass none.",
        });
      }
      if (origin !== "owner_stated"
        && !claimsAQuote
        && !ownerJustAffirmed(context.history)
        && !ownerAnsweredAQuestion(context.history)) {
        return JSON.stringify({
          error: "no_answer_yet",
          say: "You have not had an answer yet. Put the recommendation to them and wait — do not record a goal they have not agreed to.",
        });
      }

      const sourceByOrigin = {
        owner_stated: SOURCE.OWNER_STATED,
        owner_agreed: SOURCE.OWNER_AGREED,
        owner_corrected: SOURCE.OWNER_CORRECTED,
      };

      const res = await persistStrategyField({
        supabase, userId, conversationId, conversation,
        productId,
        name: "objective",
        value: normalizeObjective({ objective, why }),
        status: STATUS.SETTLED,
        source: sourceByOrigin[origin] || SOURCE.OWNER_AGREED,
        ownerSaid: owner_said || null,
      });

      if (!res.persisted) {
        return JSON.stringify({
          error: "not_saved",
          reason: res.skipped,
          say: "That could not be saved. Carry on from what they said, but do not claim it is on the record.",
        });
      }

      return JSON.stringify({
        recorded: true,
        objective,
        // What this knocked over. Changing the goal after a budget was priced invalidates
        // every number that budget carried — see INVALIDATES.
        stale: res.stale || [],
        next: (res.stale || []).includes("economics")
          ? "⚠️ This changed the goal AFTER a budget was priced, so every number you have quoted was for the other campaign. Say that plainly in one line, then re-ground the budget for THIS objective before quoting anything."
          : "Now move to the budget. Ask what they are comfortable spending a day — do NOT volunteer a number of your own unless they ask you to pick.",
      });
    },
  });
}
