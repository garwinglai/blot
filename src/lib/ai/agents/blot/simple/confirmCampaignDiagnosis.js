/**
 * confirm_campaign_diagnosis — the owner's answer, recorded.
 *
 * ## ⚠️ A CORRECTION MUST COST ZERO EXTRA TURNS
 *
 * The overrides are optional parameters rather than a separate "revise" tool because
 * people do not answer a diagnosis with "approved". They answer with "yeah but they're
 * mostly repeat customers" — an agreement and a correction in one sentence. If taking
 * the correction costs a whole extra round trip, the owner watches Blot spend a turn
 * writing down what they just said, which is the difference between a colleague and a
 * form.
 *
 * ## The quote gate, and why it has a second disjunct
 *
 * `ownerReallySaid` alone deadlocks on the most common answer in the product. Blot asks
 * a question, the owner types "yes", and there is no eight-character quote to find — so
 * the gate refuses forever and the beat never closes. `ownerJustAffirmed` covers exactly
 * that shape: last message is the user's, short, affirmative, and the message before it
 * was a question of ours.
 *
 * ## ⚠️ "skipped" IS A REAL OUTCOME AND IT STAMPS THE SAME TIMESTAMP
 *
 * Declining has to end the rung in STATE, not merely in prose. Without it the next turn
 * reads an unsettled diagnosis and re-proposes the thing they just waved off, which is
 * the single most irritating failure a conversational product can have.
 */

import { tool } from "ai";
import { z } from "zod";

// frameworks.js has zero imports of its own, so this costs nothing at load time —
// same reason awarenessShots.js reaches for it rather than keeping a second list.
import { AWARENESS_STAGES } from "@/lib/ai/agents/blot/creativePhase/generation/frameworks";
import { ownerWords, ownerReallySaid, ownerJustAffirmed, ownerAnsweredAQuestion } from "./ownerQuote";
import { settleCampaignDiagnosis, readCampaignDiagnosis } from "@/lib/ads/business/campaignDiagnosis";
import { recordOfferDecision } from "@/lib/ads/strategy/recordOffer";
import { recordDiagnosisDecisions } from "@/lib/ads/strategy/recordDiagnosis";
import { tagCampaignsToProduct, inferredCampaignIds } from "@/lib/ads/business/tagCampaignProduct";

export function createConfirmCampaignDiagnosisTool(context) {
  const { supabase, userId, conversationId, conversation } = context;

  return tool({
    /**
     * ## ⚠️ THIS TOOL SERVES THREE BEATS AND MUST NOT SETTLE ALL THREE AT ONCE
     *
     * It used to say "record their answer, then open the angles in the same message", and
     * its `awareness` and `buyer_thesis` fields both said "pass it on approved to record
     * your own call". That was right when the diagnosis owned four fields. It is now the
     * bug that would kill the two beats split out of it: one call at the audit carrying a
     * buyer and a stage settles both, `icpSettled` and `awarenessSettled` read true, and
     * the ladder walks past two checkpoints the owner never saw. Identical in shape to the
     * offer defect directly below, which cost a whole rung.
     *
     * So each beat passes ONLY its own field, and the description says which is which.
     */
    description:
      "Record what the user settled, one decision at a time. This serves three steps and you pass only the field "
      + "that step is on: at the AUDIT pass outcome (and lead_destination if they chose one); at the BUYER step pass "
      + "buyer_thesis once they have picked one; at the FUNNEL step pass awareness once they have picked one. "
      + "Never pass buyer_thesis or awareness before the user has actually chosen it — each has its own step, and "
      + "recording your own read early skips the checkpoint they were meant to see. "
      + "Pass outcome 'approved' when they agreed, 'corrected' with the fields they moved, or 'skipped' when they "
      + "waved it off. A decline is a real answer and must be recorded, or you will propose it at them again.",
    inputSchema: z.object({
      outcome: z.enum(["approved", "corrected", "skipped"])
        .describe("'approved' = they agreed. 'corrected' = they agreed but moved something; pass what they moved. 'skipped' = they declined to work through it or told you to get on with it."),
      // ⚠️ OPTIONAL NOW. It was required at min(2), so a model with no clean quote to
      // hand back — the owner answered the diagnosis's question rather than agreeing
      // with it — had to either invent one and be refused, or not call the tool. Three
      // live runs settled nothing. Pass it when there is a real quote; omit it when
      // they simply answered, and the answer itself is the evidence.
      owner_said: z.string().optional()
        .describe("What the user actually typed, VERBATIM, in the reply you are acting on — never your paraphrase. This is checked against the transcript, so OMIT it rather than approximating when they answered your question instead of agreeing in words."),
      awareness: z.enum(AWARENESS_STAGES).nullable().optional()
        .describe("THE FUNNEL STEP ONLY, and only once the user has picked a stage after seeing the tradeoff. Pass the stage they chose. ⚠️ Do NOT pass your own read during the audit: the funnel has its own step, and recording it early skips the moment they were meant to weigh reach against cost."),
      /**
       * ⚠️ THE THINKING STEP. Filling these four fields IS the reasoning — a model that
       * must name what the buyer does today, believes, and is stuck on cannot fall back
       * on paraphrasing the brand's value propositions. See BUYER_THESIS_RULE in
       * campaignBeat.js for the failure this was built to end.
       */
      buyer_thesis: z.object({
        does_today: z.string().min(15)
          .describe("What this person does about the problem RIGHT NOW, before your product exists to them. The real alternative — a competitor, a manual workaround, an agency, or nothing at all. Be specific enough that the owner could tell you you are wrong."),
        believes: z.string().min(15)
          .describe("Something they currently believe that is wrong, incomplete, or out of date, and that stands between them and buying. Not a slogan — a belief a real person holds. This is where the sharpest angles come from."),
        friction: z.string().min(15)
          .describe("What stops them even once they WANT it. Risk, switching cost, effort, fear of looking stupid, needing someone else's approval. The thing that makes them close the tab."),
        trigger: z.string().min(15)
          .describe("The moment the problem actually bites — the specific scene where they notice it and go looking. Concrete and time-bound, not a general state of dissatisfaction."),
      }).optional()
        .describe("THE BUYER STEP ONLY, and only once the user has picked one of the buyers you put to them, or described their own. Pass the one they chose, in their terms where they gave you words. ⚠️ Do NOT pass your own read during the audit: the buyer has its own step, and recording it early means they never got to choose. Every angle you propose afterwards must attack one of these four."),
      /**
       * ## ⚠️ THE OFFER IS ITS OWN BEAT NOW, AND THIS TOOL SETTLING IT SKIPPED THAT BEAT
       *
       * This field predates the offer rung. It settled the offer field with the
       * diagnosis's own outcome — so a diagnosis the owner approved recorded the offer as
       * `owner_agreed` too, `isDecided` read true, and the ladder walked straight past the
       * rung. Live 2026-09-12 the offer was recorded as agreed in a conversation where the
       * owner was never shown a single option, never saw what was set aside, and never
       * said a word about it. A false attribution AND a skipped checkpoint from one write.
       *
       * ⚠️ IT STILL ACCEPTS AN OFFER THE OWNER THEMSELVES NAMED, because refusing that
       * would make them repeat it. What it no longer does is settle one they never
       * discussed — see offerStandingFromDiagnosis.
       */
      offer: z.string().nullable().optional()
        .describe("ONLY when the USER themselves named a promotion during the read — \"we run 20% off first orders\". One short phrase. ⚠️ DO NOT pass null to mean full price and do not pass your own recommendation: the offer has its own beat right after this one, where every option gets priced and put to them. Passing anything here that they did not say skips that beat entirely."),
      objective: z.enum(["SALES", "LEADS", "TRAFFIC", "AWARENESS", "ENGAGEMENT"]).optional()
        .describe("Only when they CORRECTED the objective you stated back to them. Omit otherwise."),
      lead_destination: z.enum(["WEBSITE", "INSTANT_FORM"]).optional()
        .describe("LEADS campaigns only. Where leads are captured, once they have chosen. Recording it here is what stops the angles beat asking again."),
    }),
    execute: async ({ outcome, owner_said, awareness, offer, objective, lead_destination, buyer_thesis }) => {
      if (!supabase || !userId) return JSON.stringify({ error: "Authentication required" });
      if (!conversationId) return JSON.stringify({ error: "No conversation in scope." });

      const productId = conversation?.metadata?.active_product_id || null;
      const existing = readCampaignDiagnosis(conversation, { productId });
      if (!existing?.proposed_at) {
        return JSON.stringify({
          error: "nothing_proposed",
          say: "No diagnosis has been delivered for this product yet, so there is nothing for them to have answered. Call diagnose_campaign and deliver the read first.",
        });
      }

      /**
       * ⚠️ THE GATE IS ON THE TRANSCRIPT, NOT ON BLOT'S MEMORY OF IT. The failure this
       * exists for is documented on confirm_ad_scenes: the model announces an approval
       * in prose and the approval never happened. A quote it has to find in the user's
       * own words cannot be produced by a model that is confusing its own summary for
       * an answer.
       */
      /**
       * ⚠️ TWO DIFFERENT QUESTIONS, AND CONFLATING THEM DEADLOCKED THE RUNG.
       *
       * (1) Is a quote the model attributes to the owner real? That is the laundering
       *     guard and it is absolute.
       * (2) Has the owner engaged with the read at all? That is what decides whether
       *     the rung may close.
       *
       * The old gate answered both with "did they say yes", so a diagnosis that ends
       * in a question — which the beat REQUIRES it to — could never be settled by the
       * owner answering it. Three live runs stamped bypassed_at and recorded no buyer
       * thesis. See ownerAnsweredAQuestion.
       */
      const said = ownerWords(context.history);
      const claimsAQuote = typeof owner_said === "string" && owner_said.trim().length > 0;
      if (claimsAQuote && !ownerReallySaid(said, owner_said)) {
        return JSON.stringify({
          error: "not_in_transcript",
          quoted: owner_said,
          say: "That quote is not in what the user actually typed. Do not record an answer they did not give — re-read their last message and pass their real words, or pass none.",
        });
      }
      if (!claimsAQuote
        && !ownerJustAffirmed(context.history)
        && !ownerAnsweredAQuestion(context.history)) {
        return JSON.stringify({
          error: "no_answer_yet",
          say: "The user has not responded to the read yet. Wait for them rather than recording an answer they have not given.",
        });
      }

      const res = await settleCampaignDiagnosis({
        supabase, userId, conversationId, conversation,
        outcome,
        // `undefined` means they said nothing about it and the existing value stands;
        // an explicit null means they cleared it (no offer, full price).
        awareness,
        offer,
        objective,
        leadDestination: lead_destination,
        buyerThesis: buyer_thesis,
        ownerSaid: owner_said,
        settledAtIso: new Date().toISOString(),
      });

      if (!res.persisted) {
        return JSON.stringify({
          error: "not_saved",
          reason: res.skipped,
          say: "Their answer could not be saved. Carry on with the angles from what they said, but do not claim it is on the record.",
        });
      }

      /**
       * ⚠️ THE OFFER ALSO GOES ON THE STRATEGY DOCUMENT, AND THAT IS WHAT MAKES THE
       * MONEY HONEST. The diagnosis record holds the offer as a phrase and nothing
       * downstream recomputes break-even from it, so an owner who agreed a budget at
       * full price and then took a 20% discount kept a break-even that was no longer
       * true — until build time, silently, in a number nobody pointed at.
       *
       * Writing the field cascades `economics` to stale and hands back the before and
       * after, so Blot says it in the turn where changing their mind is still free.
       *
       * ⚠️ ONLY WHEN THEY ACTUALLY SETTLED ONE. `undefined` means the offer never came
       * up, which is different from null ("full price, decided") — writing on undefined
       * would record a decision out of a silence.
       */
      /**
       * ## ⚠️ ONTO THE STRATEGY DOCUMENT, WHICH IS WHAT TURNS THE CASCADE ON
       *
       * These four have only ever been PROJECTED from the diagnosis key by the temporary
       * adapter, and a projection is rebuilt on every read — so it has no history and
       * cannot invalidate anything. INVALIDATES says `awareness → angles, scenes` and
       * `buyer_thesis → angles`, and both edges have been decorative: correcting the
       * awareness stage after the angles were agreed marked nothing stale, and nobody
       * was told the angles no longer followed from the buyer they were written for.
       *
       * Written BEFORE the offer, because the offer write has its own cascade to report
       * and the owner should hear one set of consequences, not two interleaved.
       */
      const settledFields = await recordDiagnosisDecisions({
        supabase, userId, conversationId, conversation,
        productId, outcome,
        // Passed through untouched: `undefined` means the subject never came up and the
        // field must stay unset, which is different from a null they chose.
        buyerThesis: buyer_thesis,
        awareness,
        leadDestination: lead_destination,
        objective,
        ownerSaid: owner_said,
        // The destination is the owner's own pick and carries its own evidence check.
        transcript: context.history,
      }).catch(() => null);

      /**
       * ⚠️ ONLY WHAT THEY SAID, AND ONLY AS THEIR OWN STATEMENT. Anything else belongs to
       * the offer beat, which prices the options and shows them the one it set aside. A
       * value recorded here with the diagnosis's outcome closes that beat before it opens.
       */
      const offerIsTheirs = offer !== undefined
        && offer !== null
        && ownerReallySaid(ownerWords(context.history), offer);
      let offerOutcome = null;
      if (offerIsTheirs && productId) {
        const { data: productRow } = await supabase
          .from("products")
          .select("id, price_cents, margin_percent, product_type")
          .eq("id", productId)
          .eq("user_id", userId)
          .maybeSingle();

        offerOutcome = await recordOfferDecision({
          supabase, userId, conversationId, conversation,
          productId, offer, outcome: "owner_stated", ownerSaid: owner_said,
          product: productRow || null,
          // Scoped the same way every other pin read is: a projection for another
          // product says nothing about whether THIS offer goes underwater.
          projectedCpaCents:
            conversation?.metadata?.economics_pin?.product_id === productId
              ? conversation.metadata.economics_pin.projected_cpa_cents ?? null
              : null,
        }).catch(() => null);
      }

      /**
       * ## ⚠️ AN INFERENCE THEY AGREED TO IS NOT AN INFERENCE ANY MORE, SO RECORD IT
       *
       * The diagnosis told them, in their own numbers, which past campaign it was
       * reading this plan against — and said plainly when that match came from where
       * the ads pointed rather than from a tag. Agreeing to the read is agreeing to
       * that. Dropping it means the next campaign for the same product re-derives the
       * same guess and the owner watches Blot work out something they already
       * confirmed.
       *
       * ⚠️ NOT ON "skipped". Waving a read off is the one outcome that is explicitly
       * NOT agreement with its contents, and a durable tag must never come out of
       * someone telling us to get on with it.
       *
       * ⚠️ AND BLOT SAYS IT OUT LOUD. A silent write to the owner's own account is
       * the kind of thing that is fine until the day they notice it and wonder what
       * else happened without being mentioned. It is one clause, and it is also the
       * affordance that tells them they can change it.
       */
      let linked = null;
      if (outcome !== "skipped" && productId) {
        const ids = inferredCampaignIds(existing.facts?.past_performance);
        const res2 = ids.length
          ? await tagCampaignsToProduct({ supabase, userId, productId, metaCampaignIds: ids })
          : null;
        if (res2?.tagged?.length) linked = res2.names;
      }

      /**
       * ⚠️ A CORRECTION THAT MOVES THE MONEY HAS TO BE SAID IN THE SAME BREATH.
       *
       * Correcting the objective at this beat invalidates the economics and the budget,
       * because the pin was priced for a different campaign. Today diagnose_campaign
       * REFUSES on that mismatch and sends Blot away to re-price; naming it here is the
       * version that does not cost the owner a turn. The cascade already recorded it —
       * this is only making sure Blot knows to speak it while changing their mind is
       * still free.
       */
      const knockedOver = settledFields?.stale || [];

      return JSON.stringify({
        recorded: true,
        outcome,
        ...(knockedOver.length ? {
          now_stale: knockedOver,
          say_about_stale:
            `That answer moved ${knockedOver.join(" and ")}, which ${knockedOver.length === 1 ? "was" : "were"}`
            + " settled against what you had said before. Say so in one clause and give them the new"
            + " number if you have it. Do not make them find out at build time.",
        } : {}),
        ...(linked ? {
          linked_campaigns: linked,
          say_about_link: `Now that they have agreed, ${linked.length === 1 ? "that campaign is" : "those campaigns are"} linked to this product on their account (${linked.join(", ")}), so the next campaign for it starts from a fact instead of a guess. Mention it in ONE short clause, not a sentence of its own, and only if you are already talking about their past results. Tell them they can change it on the campaign if it is wrong.`,
        } : {}),
        awareness: res.record?.awareness || null,
        offer: res.record?.offer ?? null,
        lead_destination: res.record?.lead_destination || null,
        ...(offerOutcome?.recorded
          ? {
            offer_impact: {
              break_even_before_cents: offerOutcome.impact?.before?.break_even_cents ?? null,
              break_even_after_cents: offerOutcome.impact?.after?.break_even_cents ?? null,
              moved: (offerOutcome.stale || []).includes("economics"),
              goes_underwater: offerOutcome.underwater?.now_underwater ?? null,
            },
            say_about_offer: offerOutcome.say,
          }
          : {}),
        next: "Open the angles in THIS message. Do not spend a turn confirming that you wrote their answer down.",
      });
    },
  });
}
