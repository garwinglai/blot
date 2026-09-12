/**
 * consult_offer_options — what each offer on the table would cost, before one is picked.
 *
 * ## ⚠️ THE NUMBER THAT SET BREAK-EVEN WAS A GUESS NOBODY SAW
 *
 * The offer used to arrive as one line inside the angles message, carrying a
 * `margin_impact_pct_points` the model estimated. `applyOfferToEconomics` fed that
 * estimate into break-even in BOTH resolution points, so a figure the owner never read
 * and never agreed to set the ceiling on what a sale was allowed to cost.
 *
 * This tool does the arithmetic instead, on every option at once and the same way, so the
 * comparison is real and the figures Blot quotes are ones it was handed rather than ones
 * it worked out mid-sentence.
 *
 * ## ⚠️ IT PRICES. IT DOES NOT RECOMMEND, AND IT HAS NO LADDER OF ITS OWN.
 *
 * There is no table here saying what a "strong" offer is. What an offer is worth depends
 * on the margin, the price, the buyer's awareness and what competitors are already doing,
 * and we know one of those. Blot decides; this makes sure the decision is priced.
 *
 * ## ⚠️ IT REPORTS WHAT THEIR OWN PAGE ALREADY ADVERTISES
 *
 * Discovery comes from the page audit, not from a cold question. "I saw 20% off first
 * order on your site, should the ads carry it" is a fact about their business. "What
 * promotions do you run?" is a form.
 */

import { tool } from "ai";
import { z } from "zod";

import { buildOfferOptions, offerCanBeTheVariable } from "@/lib/ads/business/offerLadder";
import { readStrategyWithLegacy } from "@/lib/ads/strategy/legacyStrategy";
import { fieldValue, readField, wasAgreed, fieldStatus } from "@/lib/ads/strategy/readStrategy";
import { persistStrategyField } from "@/lib/ads/strategy/persistStrategy";
import { STATUS, SOURCE } from "@/lib/ads/strategy/strategyShape";
import { ownerWords, ownerReallySaid } from "./ownerQuote";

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

export function createConsultOfferOptionsTool(context) {
  const { supabase, userId, conversation, adCurrency = "USD" } = context;

  return tool({
    description:
      "Price every offer worth considering for this campaign against the same break-even, including "
      + "full price. Call it once at the start of the offer beat, BEFORE you recommend anything. "
      + "⚠️ AN OFFER IS A PROMOTION THAT COSTS MARGIN: a discount, free shipping, a bundle, a "
      + "guarantee with a refund cost. A free trial, a demo, a consultation, a free quote — the "
      + "standard way this business already converts and already on their page — is NOT an offer. "
      + "It is the conversion mechanism, it belongs in the ad copy either way, and proposing it as "
      + "an offer is proposing nothing. "
      + "Returns what their own landing page already advertises, what each option does to break-even, "
      + "how much room is left to pay for a sale, and which costs are confirmed rather than estimated. "
      + "Quote its figures — never compute what a discount costs yourself, which is the habit this "
      + "tool exists to replace.",
    inputSchema: z.object({
      candidates: z.array(z.object({
        description: z.string().min(3)
          .describe("The offer in the words the customer would read it: '20% off your first order', 'Free shipping over $50', 'Buy 2 get 1 free', '60-day money-back guarantee'."),
        type: z.string().optional()
          .describe("What kind it is, in your own words: discount, free_shipping, bundle, guarantee, lead_magnet, trial. Free text — there is no house list."),
        margin_impact_pct_points: z.number().optional()
          .describe("How many MARGIN POINTS this gives away. 20% off a product sold at 70% margin costs roughly 20 points. OMIT IT when you do not know rather than estimating: an omitted cost comes back marked as needing confirmation, and a guessed one comes back looking like a fact."),
        aov_impact_pct: z.number().optional()
          .describe("How much it moves the average order, as a percent. A bundle can raise it; a discount lowers it. Omit when unknown."),
        /**
         * ⚠️ THE QUOTE GATE, SAME AS EVERY OTHER APPROVAL ON THIS PATH. A cost claimed as
         * the owner's is checked against what they actually typed. Without this the model
         * can launder its own estimate into a confirmed number by asserting they said it.
         */
        owner_stated_cost: z.string().optional()
          .describe("If the USER told you what this offer costs them, their words VERBATIM. Checked against the transcript — omit rather than approximate. This is the only way a cost is treated as confirmed."),
      })).max(6).default([])
        .describe("Offers you think are worth pricing. Reason from THIS business and THIS margin. An empty list is fine on the first call: full price and whatever their page already runs are priced regardless."),
    }),
    execute: async ({ candidates = [] }) => {
      if (!supabase || !userId) return JSON.stringify({ error: "Authentication required" });

      const meta = conversation?.metadata || {};
      const productId = meta.active_product_id || null;
      if (!productId) {
        return JSON.stringify({
          error: "no_product",
          say: "No product is in scope, so there is nothing to price an offer against.",
        });
      }

      const { data: product } = await supabase
        .from("products")
        .select("id, title, price_cents, margin_percent, product_type")
        .eq("id", productId)
        .eq("user_id", userId)
        .maybeSingle();

      const doc = readStrategyWithLegacy(conversation, { productId });

      /**
       * ⚠️ THE STANDING PROPOSAL IS THE PAGE'S, NOT BLOT'S. The diagnosis writes whatever
       * the landing-page read found onto the offer field as a proposal. Surfacing it here
       * is what turns "what promotions do you run" into "I saw this on your site".
       */
      const standing = fieldValue(doc, "offer");
      const standingField = readField(doc, "offer");
      const fromTheirPage = standingField.source === "blot_derived" && standing ? standing : null;

      const said = ownerWords(context.history);
      const confirmedDescriptions = [];
      const priced = [];

      // A settled offer the OWNER moved has a cost they already stood behind.
      if (wasAgreed(doc, "offer") && standing?.description) {
        confirmedDescriptions.push(standing.description);
      }

      for (const c of candidates) {
        if (c.owner_stated_cost && ownerReallySaid(said, c.owner_stated_cost)) {
          confirmedDescriptions.push(c.description);
        }
        priced.push({
          type: c.type ?? null,
          description: c.description,
          margin_impact_pct_points: Number.isFinite(c.margin_impact_pct_points)
            ? c.margin_impact_pct_points : null,
          aov_impact_pct: Number.isFinite(c.aov_impact_pct) ? c.aov_impact_pct : null,
          new_customers_only: null,
          applies_to_ad_index: null,
        });
      }
      // Their own page's offer is always priced, whether or not Blot thought to pass it.
      if (fromTheirPage && !priced.some((p) => p.description === fromTheirPage.description)) {
        priced.unshift(fromTheirPage);
      }

      const { options, any_unconfirmed } = buildOfferOptions({
        product,
        candidates: priced,
        projectedCpaCents: projectedCpaFor(conversation, productId),
        currency: adCurrency,
        confirmedDescriptions,
      });

      const variable = offerCanBeTheVariable({ anglesAreVarying: true });

      /**
       * ## ⚠️ THE RUNG HAD NO WAY TO CLOSE WITHOUT THE MODEL REMEMBERING A TOOL
       *
       * `confirm_offer` is a pure recorder, and pure recorders do not get called — this
       * repo has written that down twice and I built one anyway. Live 2026-09-12 Blot
       * recommended full price SIX times across seven turns, the owner said yes five
       * times, and the offer field was never written at all.
       *
       * The pattern that works is the one the objective now uses: the tool that ALWAYS
       * runs records a PROPOSAL, and the owner's answer settles it deterministically
       * (settleOnAffirm). This tool always runs, because Blot wants its numbers.
       *
       * ⚠️ IT ONLY PROPOSES THE STATUS QUO, AND ONLY WHEN THERE IS NO OTHER CANDIDATE.
       * With no promotion on their page and nothing Blot is weighing, "full price" is not
       * a decision invented on their behalf — it is what a visitor sees today, written
       * down. The moment Blot is considering something else, guessing which one they
       * agreed to would be a real misrecord, so this stays silent and confirm_offer owns
       * it.
       */
      let proposedFullPrice = false;
      if (!fromTheirPage && priced.length === 0 && fieldStatus(doc, "offer") === STATUS.UNSET) {
        const res = await persistStrategyField({
          supabase, userId, conversationId: context.conversationId, conversation,
          productId,
          name: "offer",
          value: null,
          status: STATUS.PROPOSED,
          source: SOURCE.BLOT_PROPOSED,
          // A proposal moves no money; only a decision to RUN one touches the economics.
          invalidates: [],
        }).catch(() => null);
        proposedFullPrice = Boolean(res?.persisted);
      }

      return JSON.stringify({
        full_price_on_the_record: proposedFullPrice,
        product: product ? {
          title: product.title,
          price_cents: product.price_cents ?? null,
          margin_percent: product.margin_percent ?? null,
        } : null,
        on_their_page: fromTheirPage
          ? {
            description: fromTheirPage.description,
            say: "Their own landing page advertises this. Say you saw it — it is a fact about their"
              + " business, not a guess — and ask whether the ads should carry the same thing.",
          }
          : {
            description: null,
            say: "Their landing page advertises no promotion, so full price is what a visitor sees"
              + " today. Do not imply you found one.",
          },
        options,
        any_unconfirmed,
        offer_is_campaign_wide: variable,
        /**
         * ⚠️ THE MISSING FIELD IS THE ONE QUESTION WORTH A TURN. Break-even is revenue ×
         * margin, so with no margin on record every figure here is null and an offer
         * decision cannot be priced at all.
         */
        missing: options[0]?.unknowable || null,
        next:
          "Pick ONE and say which you set aside and why, quoting the break-even figures above rather"
          + " than computing your own. Full price is a real answer and often the right one. If"
          + " any_unconfirmed is true it means one OFFER's cost is unknown — ask what that DISCOUNT"
          + " would cost them, never what their product margin is. ⚠️ THE PRODUCT'S MARGIN IS ALREADY"
          + " ON RECORD and is printed above: asking for it is asking them to repeat themselves, and"
          + " live 2026-09-12 Blot asked for it, was told 30%, and then correctly went on using the"
          + " 75% already on file — a question that cost a turn and changed nothing."
          + " Then stop. Call confirm_offer on the turn they answer."
          + " ⚠️ IF full_price_on_the_record IS TRUE, full price is already written down as your"
          + " proposal. Say it in ONE line and move on the moment they agree. Do not put it to them"
          + " a second time: that is six identical recommendations in seven turns, which is what"
          + " happened the day this was written.",
      });
    },
  });
}
