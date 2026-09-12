/**
 * confirm_angles — the owner has agreed what the ads will argue.
 *
 * This is the rung's missing terminal artifact. See recordAngles.js for the loop it ends
 * and the ordering it enforces.
 *
 * ⚠️ IT DOES NOT PROPOSE. Blot puts the angles to the owner in chat, in its own words;
 * this records what they agreed to. A tool that both proposed and recorded would be able
 * to close the beat on angles the owner never read, which is the failure confirm_ad_scenes
 * already had to be hardened against.
 */

import { tool } from "ai";
import { z } from "zod";

import { recordAngles, THESIS_SLOTS } from "@/lib/ads/strategy/recordAngles";
import { readStrategyWithLegacy } from "@/lib/ads/strategy/legacyStrategy";
import { fieldValue, readField } from "@/lib/ads/strategy/readStrategy";
import { persistStrategyField } from "@/lib/ads/strategy/persistStrategy";
import { STATUS, SOURCE } from "@/lib/ads/strategy/strategyShape";
import { ANGLE_STRATEGIES } from "@/lib/ai/agents/blot/creativePhase/generation/frameworks";
import { ownerWords, ownerReallySaid, ownerJustAffirmed, ownerAnsweredAQuestion } from "./ownerQuote";
import { adLabelList } from "@/lib/ads/creative/adNumbering";

export function createConfirmAnglesTool(context) {
  const { supabase, userId, conversationId, conversation } = context;

  return tool({
    description:
      "Record the angle set the user agreed to. Call this on the turn they say yes to the angles you "
      + "put to them — not before, and not to propose. Until this is called nothing knows the angles "
      + "are settled, so the conversation keeps circling back to them. After this, draft the pictures.",
    inputSchema: z.object({
      angles: z.array(z.object({
        label: z.string().min(1)
          .describe("The angle's name as you showed it to the user. Plain and descriptive, stating what it SELLS."),
        buyer_reason: z.string().min(12)
          .describe("The DISTINCT reason this person acts, in the buyer's terms. Must be materially different from every other angle's — two angles selling the same benefit is a failed set however differently they are worded."),
        hook: z.string().optional()
          .describe("The exact hook line you proposed for this angle, word for word as the user read it."),
        angle_strategy: z.enum(ANGLE_STRATEGIES)
          .describe("Which buyer motivation this angle attacks. NO TWO ANGLES MAY SHARE ONE — if you cannot find a unique motivation, drop the angle rather than duplicate."),
        awareness: z.string().optional()
          .describe("What this angle's reader already knows: unaware / problem_aware / solution_aware / product_aware / most_aware. Spread the set rather than stacking one stage."),
        thesis_slot: z.enum(THESIS_SLOTS).optional()
          .describe("Which part of the buyer thesis this angle attacks: does_today (the alternative they use now), believes (what they hold that is wrong), friction (what stops them), trigger (the moment it bites). Each angle attacks exactly one, and no two share."),
      })).min(1).max(8),
      owner_said: z.string().optional()
        .describe("What the user actually typed agreeing to these, VERBATIM. Checked against the transcript — omit rather than approximate."),
    }),
    execute: async ({ angles, owner_said }) => {
      if (!supabase || !userId) return JSON.stringify({ error: "Authentication required" });
      if (!conversationId) return JSON.stringify({ error: "No conversation in scope." });

      const productId = conversation?.metadata?.active_product_id || null;
      if (!productId) {
        return JSON.stringify({ error: "no_product", say: "No product is in scope, so there is nothing to record angles against." });
      }

      // The same transcript gate every other approval in this flow uses.
      const said = ownerWords(context.history);
      const claimsAQuote = typeof owner_said === "string" && owner_said.trim().length > 0;
      if (claimsAQuote && !ownerReallySaid(said, owner_said)) {
        return JSON.stringify({
          error: "not_in_transcript",
          say: "That quote is not in what the user typed. Pass their real words, or none.",
        });
      }
      if (!claimsAQuote && !ownerJustAffirmed(context.history) && !ownerAnsweredAQuestion(context.history)) {
        return JSON.stringify({
          error: "no_answer_yet",
          say: "They have not agreed to these yet. Put the angles to them and wait.",
        });
      }

      const doc = readStrategyWithLegacy(conversation, { productId });
      const thesis = fieldValue(doc, "buyer_thesis");

      const res = await recordAngles({
        supabase, userId, conversationId, conversation,
        productId, angles, ownerSaid: owner_said,
        hasThesis: Boolean(thesis),
      });

      if (res.reason === "no_thesis") {
        return JSON.stringify({
          error: "no_buyer_thesis",
          say:
            "There is no buyer thesis on record, so these angles were written before anyone decided "
            + "who the ads are for. Call confirm_campaign_diagnosis with buyer_thesis first — what "
            + "this person does today, what they believe that is wrong, what stops them, and when the "
            + "problem bites — then call this again. Do this in ONE message, not two turns.",
        });
      }

      if (res.reason === "duplicate_angles") {
        /**
         * ⚠️ NAMED, NOT JUST REFUSED. "Two of these are the same" sends the model round
         * to reword them. Saying WHICH two and on WHAT axis is what makes it go and find
         * a different motivation instead.
         */
        const pairs = res.clashes.map((c) => {
          const a = res.angles[c.a]?.label || `angle ${c.a + 1}`;
          const b = res.angles[c.b]?.label || `angle ${c.b + 1}`;
          return c.on === "angle_strategy"
            ? `"${a}" and "${b}" both attack the same motivation (${res.angles[c.a].angle_strategy})`
            : `"${a}" and "${b}" give the same buyer reason in different words`;
        });
        return JSON.stringify({
          error: "duplicate_angles",
          clashes: pairs,
          say:
            `These are not ${res.angles.length} angles, they are fewer wearing more hats: ${pairs.join("; ")}. `
            + "A set that tests one idea twice teaches nothing and costs a whole campaign's spend. "
            + "Drop one and go find a reason you have not used — a moment the problem bites, an "
            + "objection that stops the sale, a belief they hold that is wrong, a risk they fear. "
            + "Two sharp angles beat four blurred ones: if there are only two real reasons here, say "
            + "so and propose two.",
        });
      }

      if (!res.recorded) {
        return JSON.stringify({
          error: "not_saved",
          reason: res.reason,
          say: "That could not be saved. Carry on from what they said, but do not claim the angles are locked.",
        });
      }

      /**
       * ## ⚠️ THE OFFER RIDES OUT ON THE MESSAGE THEY JUST APPROVED
       *
       * When their page advertises no promotion, the offer rung collapses into one clause
       * inside this same message: "no promotion on your page, so these run at full price".
       * Nothing then recorded it, so the rung stayed open forever and the ladder could
       * never reach the pictures — and live 2026-09-12 the alternative was worse: Blot
       * said nothing about the offer at all and it went unrecorded AND unmentioned.
       *
       * ⚠️ OWNER_AGREED IS THE HONEST SOURCE HERE, not derived. They approved a message
       * that stated full price; agreement to the whole message is agreement to the clause
       * in it. Same pattern as every other recorder that rides a visible tool — see
       * [[project_recorders_ride_on_visible_tools]].
       *
       * ⚠️ AND NEVER OVER AN ANSWER. A real offer decision, or a promotion read off their
       * page awaiting one, both leave the field non-UNSET and this does nothing.
       */
      /**
       * ⚠️ UNSET *OR* BLOT'S OWN FULL-PRICE PROPOSAL, AND THE SECOND CASE IS A DEADLOCK
       * THIS WOULD OTHERWISE LEAVE. `consult_offer_options` writes `offer: null` as a
       * PROPOSAL when their page advertises nothing. If the owner then answers the angles
       * with anything other than a bare yes — "these look good but swap the second one" —
       * `settleAffirmedProposal` does not fire, this would not fire either, and the offer
       * stays PROPOSED forever. The rung never closes and the pictures beat is unreachable.
       *
       * ⚠️ NEVER OVER A PROMOTION READ OFF THEIR PAGE. A proposal carrying a description is
       * a real offer awaiting a real decision; settling THAT here would record a discount
       * they were never asked about. Only the null one — full price, which is what every
       * figure in the plan was already computed at — rides out on this.
       */
      const offerNow = readField(doc, "offer");
      const offerIsOpen = offerNow.status === STATUS.UNSET
        || (offerNow.status === STATUS.PROPOSED && offerNow.value == null);
      let fullPriceRecorded = false;
      if (offerIsOpen) {
        const offerRes = await persistStrategyField({
          supabase, userId, conversationId, conversation,
          productId,
          name: "offer",
          value: null,
          status: STATUS.SETTLED,
          source: SOURCE.OWNER_AGREED,
          ownerSaid: owner_said || null,
          // Full price moves no money: it is what every figure was already computed at.
          invalidates: [],
        }).catch(() => null);
        fullPriceRecorded = Boolean(offerRes?.persisted);
      }

      return JSON.stringify({
        recorded: true,
        ...(fullPriceRecorded ? {
          offer_recorded: "full_price",
          say_about_offer:
            "The offer is now on record as full price, no promotion. If you did not already say"
            + " that in this message, say it in one clause — the brief will show it and they"
            + " should hear it from you first.",
        } : {}),
        angle_count: res.angles.length,
        ads: adLabelList(res.angles.map((_, i) => i)),
        next:
          "The angles are settled. Now draft the pictures with propose_ad_scenes in THIS message — "
          + "recording their answer is not a beat of its own, and making them wait a turn to watch "
          + "you write it down is what makes software feel like paperwork.",
      });
    },
  });
}
