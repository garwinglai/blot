/**
 * confirm_offer — the owner has decided what this campaign runs, including full price.
 *
 * The offer rung's terminal artifact. Without it the rung has nothing to close on and
 * behaves exactly like the angles rung did before `confirm_angles` existed: proposed,
 * answered, proposed again.
 *
 * ## ⚠️ IT ASKS WHAT WAS SET ASIDE, AND THAT IS NOT BOOKKEEPING
 *
 * A decision with no rejected alternative is an order taken, not advice given. It is also
 * the thing that makes the choice auditable later — when the campaign underperforms, "we
 * ran full price because 20% off put break-even under the projected cost per sale" is a
 * reason somebody can check. The owner asked for exactly this: the pick AND the
 * alternative it rejected.
 *
 * ## ⚠️ "NO OFFER" IS A DECISION AND IT IS RECORDED LIKE ONE
 *
 * `offer: null` is a legitimate settled value meaning full price. Most of these
 * businesses should land there, and recording it is what stops the offer being
 * re-proposed at them two beats later.
 */

import { tool } from "ai";
import { z } from "zod";

import { recordOfferDecision } from "@/lib/ads/strategy/recordOffer";
import { ownerWords, ownerReallySaid, ownerJustAffirmed, ownerAnsweredAQuestion } from "./ownerQuote";

/**
 * The projected cost per result, scoped to the PRODUCT only.
 *
 * ⚠️ NOT `readEconomicsPin`, WHICH ALSO SCOPES ON OBJECTIVE and returns null when the
 * caller does not pass one — so calling it without the objective silently prices every
 * option against no projection at all, and the headroom column comes back empty with no
 * error anywhere. runBlot scopes inline for the same reason; this matches it.
 */
function projectedCpaFor(conversation, productId) {
  const pin = conversation?.metadata?.economics_pin;
  if (!pin || pin.product_id !== productId) return null;
  return Number.isFinite(pin.projected_cpa_cents) ? pin.projected_cpa_cents : null;
}

export function createConfirmOfferTool(context) {
  const { supabase, userId, conversationId, conversation } = context;

  return tool({
    description:
      "Record the offer decision the user just made — including 'full price, no offer', which is a "
      + "real decision and the most common one. Call it on the turn they answer, never to propose. "
      + "Until this is called nothing knows the offer is settled, so the conversation circles back "
      + "to it. Pass the alternative you set aside: a pick with no rejected option is an order taken, "
      + "not advice given.",
    inputSchema: z.object({
      /**
       * ⚠️ NULLABLE, NOT OPTIONAL, AND THE DIFFERENCE MATTERS. An omitted offer is
       * indistinguishable from a forgotten one; an explicit null is the owner choosing
       * full price. The field records the second and must never infer it from the first.
       */
      offer: z.object({
        description: z.string().min(3)
          .describe("The offer as the customer reads it, word for word as you put it to the user."),
        type: z.string().optional()
          .describe("What kind it is, in your own words. Free text — there is no house list."),
        margin_impact_pct_points: z.number().optional()
          .describe("Margin points given up, from consult_offer_options or from what the user told you. Omit rather than estimate."),
        aov_impact_pct: z.number().optional()
          .describe("How much it moves the average order, as a percent. Omit when unknown."),
        new_customers_only: z.boolean().optional()
          .describe("True when it only applies to first-time buyers."),
      }).nullable()
        .describe("The offer they chose, or NULL for full price with no offer. Null is a real answer and the right one for most of these businesses — pass it explicitly rather than skipping the call."),
      outcome: z.enum(["approved", "corrected", "owner_stated"])
        .describe("'approved' = they took your recommendation. 'corrected' = they picked something else, or changed it. 'owner_stated' = they arrived with this offer and you did not propose it. Be honest: this decides whether Blot may later say they agreed."),
      set_aside: z.string().min(3)
        .describe("The option you did NOT pick and WHY, in one line, using the break-even figures: 'set aside 20% off — it put break-even at $33 against a projected $35 a sale'. Required. A decision with no rejected alternative is an order taken, not advice given."),
      owner_said: z.string().optional()
        .describe("What the user actually typed, VERBATIM. Checked against the transcript — omit rather than approximate."),
    }),
    execute: async ({ offer, outcome, set_aside, owner_said }) => {
      if (!supabase || !userId) return JSON.stringify({ error: "Authentication required" });
      if (!conversationId) return JSON.stringify({ error: "No conversation in scope." });

      const productId = conversation?.metadata?.active_product_id || null;
      if (!productId) {
        return JSON.stringify({
          error: "no_product",
          say: "No product is in scope, so there is nothing to record an offer against.",
        });
      }

      // The same transcript gate every other approval on this path uses.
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
          say: "They have not answered the offer question yet. Put the options to them and wait.",
        });
      }

      const { data: product } = await supabase
        .from("products")
        .select("id, price_cents, margin_percent, product_type")
        .eq("id", productId)
        .eq("user_id", userId)
        .maybeSingle();


      const res = await recordOfferDecision({
        supabase, userId, conversationId, conversation,
        productId,
        offer: offer || null,
        outcome,
        ownerSaid: owner_said || null,
        product,
        projectedCpaCents: projectedCpaFor(conversation, productId),
      });

      if (!res.recorded) {
        return JSON.stringify({
          error: "not_saved",
          reason: res.reason,
          say: "That could not be saved. Carry on from what they said, but do not claim the offer is locked.",
        });
      }

      return JSON.stringify({
        recorded: true,
        offer: res.offer,
        full_price: res.offer == null,
        set_aside,
        impact: res.impact,
        stale: res.stale,
        underwater: res.underwater,
        /**
         * ⚠️ `say` IS null WHENEVER THE MONEY DID NOT MOVE, and that silence is correct.
         * Announcing "no change to your economics" spends the owner's attention on a
         * non-event. See recordOffer's buildSay.
         */
        say_about_impact: res.say,
        next:
          "The offer is settled and it is campaign-wide — every ad carries the same one. Now open the"
          + " angles in THIS message. Recording their answer is not a beat of its own, and making them"
          + " wait a turn to watch you write it down is what makes software feel like paperwork."
          + " Do NOT give one angle an offer another does not have: that turns the constant into a"
          + " second variable and no result can then be read.",
      });
    },
  });
}
