/**
 * The diagnosis beat's four decisions, written to the strategy document.
 *
 * ## ⚠️ THESE FIELDS HAVE BEEN PROJECTED, NOT WRITTEN, AND A PROJECTION CANNOT CASCADE
 *
 * `diagnosis`, `buyer_thesis`, `awareness` and `lead_destination` have lived only on the
 * `campaign_diagnosis` metadata key, reached through the temporary adapter in
 * legacyStrategy.js. That adapter is a READ-TIME view — it never persists — so the
 * fields it invents have no history and, critically, cannot participate in the
 * invalidation graph. INVALIDATES says `awareness → angles, scenes` and
 * `buyer_thesis → angles`, and both edges have been decorative: a projected field is
 * rebuilt from scratch on every read, so changing the awareness stage after the angles
 * were agreed marked nothing stale and nobody was told the angles no longer followed
 * from the buyer.
 *
 * Writing them for real is what turns that graph on. It is also four of the nine fields
 * still standing between this repo and deleting the adapter.
 *
 * ## ⚠️ THE STANDING COMES FROM THE OUTCOME, AND "skipped" IS NOT AGREEMENT
 *
 * Mirrors diagnosisWasAgreed rather than re-deciding it, because the difference is
 * load-bearing: a value Blot proposed and the owner waved away may be USED and may not
 * be ATTRIBUTED. "We agreed to target problem-aware buyers" is a false sentence when
 * nobody agreed, and it is the kind of false sentence that costs an owner's trust the
 * moment they notice it.
 */

import { persistStrategyField, persistStrategyFields } from "./persistStrategy";
import { ownerWords } from "@/lib/ai/agents/blot/simple/ownerQuote";
import { STATUS, SOURCE, normalizeObjective } from "./strategyShape";

/**
 * How firmly the diagnosis holds what it settled.
 *
 * @returns {[string, string]} [status, source]
 */
export function standingFor(outcome) {
  if (outcome === "approved") return [STATUS.SETTLED, SOURCE.OWNER_AGREED];
  if (outcome === "corrected") return [STATUS.SETTLED, SOURCE.OWNER_CORRECTED];
  // skipped, or anything unrecognised. The rung ended; its contents were not endorsed.
  return [STATUS.PROPOSED, SOURCE.BLOT_PROPOSED];
}

/**
 * The facts half — what the tools actually returned, stamped before the owner has read
 * a word of it.
 *
 * ⚠️ SETTLED BUT NEVER ATTRIBUTABLE. It is a record of what the page read, the pixel
 * check and the arithmetic produced, so it is firm; and nobody agrees to a fact sheet,
 * so its source is derived. `diagnosis` invalidates nothing, which is why re-running the
 * read on a later turn is free.
 */
export async function recordDiagnosisFacts({
  supabase, userId, conversationId, conversation,
  productId, facts, mustNotClaim, firstCampaign, nowIso = null,
}) {
  return persistStrategyField({
    supabase, userId, conversationId, conversation,
    productId,
    name: "diagnosis",
    value: {
      facts: facts ?? null,
      must_not_claim: Array.isArray(mustNotClaim) ? mustNotClaim : [],
      first_campaign: Boolean(firstCampaign),
    },
    status: STATUS.SETTLED,
    source: SOURCE.BLOT_DERIVED,
    nowIso,
  });
}


/**
 * Did the owner themselves name this destination?
 *
 * ⚠️ MATCHED ON THEIR WORDS, NOT ON BLOT'S. Both options have a plain name the owner uses
 * — "website", "instant form" — and either appearing in what THEY typed is the decision.
 * `ownerWords` excludes assistant turns for exactly this reason: Blot offering both
 * options must never count as the owner choosing one.
 */
export function destinationNamedByOwner(destination, transcript) {
  if (!destination || !transcript) return false;
  const said = ownerWords(transcript);
  if (!said) return false;
  const value = String(destination).toUpperCase();
  if (value === "WEBSITE") return /\bweb ?site\b|\bmy site\b|\blanding page\b/.test(said);
  if (value === "INSTANT_FORM") return /\binstant form\b|\bnative form\b|\bmeta form\b|\bin ?ad form\b/.test(said);
  return false;
}

/**
 * The owner's answer — everything the diagnosis settled about who the ads are for.
 *
 * ⚠️ `undefined` AND `null` ARE DIFFERENT ANSWERS AND THE DISTINCTION IS THE WHOLE
 * CONTRACT. `undefined` means the subject never came up, and writing it would record a
 * decision out of a silence — the field must stay unset so the beat that owns it stays
 * open. `null` means they cleared it, which is a real decision. settleCampaignDiagnosis
 * already draws this line; this keeps it.
 *
 * ⚠️ A CORRECTED OBJECTIVE IS WRITTEN HERE EVEN THOUGH THE GOAL BEAT OWNS THE FIELD.
 * That is not two writers for one field, it is the owner correcting a decision, which is
 * exactly what OWNER_CORRECTED exists for — and it is the one case where the cascade
 * genuinely has to fire. `objective` invalidates the economics and the budget, so an
 * owner who moves from Sales to Leads at this beat must be told their number was priced
 * for a different campaign, in the turn where changing their mind is still free. Today
 * diagnose_campaign REFUSES on that mismatch; the edge is what makes the refusal
 * unnecessary.
 *
 * @returns {Promise<{persisted:boolean, stale?:string[], skipped?:string}>}
 */
export async function recordDiagnosisDecisions({
  supabase, userId, conversationId, conversation,
  productId, outcome, buyerThesis, awareness, leadDestination, objective,
  ownerSaid = null, nowIso = null,
  /** The conversation so far, for the destination's own evidence check. */
  transcript = null,
}) {
  const [status, source] = standingFor(outcome);
  const base = { status, source, ownerSaid };
  const patches = [];

  if (buyerThesis !== undefined) patches.push({ ...base, name: "buyer_thesis", value: buyerThesis ?? null });
  if (awareness !== undefined) patches.push({ ...base, name: "awareness", value: awareness ?? null });
  /**
   * ## ⚠️ THE DESTINATION IS THE OWNER'S PICK, NOT PART OF THE READ THEY WAVED OFF
   *
   * Every other field here shares one standing, from `standingFor(outcome)`, and that is
   * right for them: the buyer thesis and the awareness stage are Blot's READ, so if the
   * owner skipped past it they are proposals nobody endorsed.
   *
   * The lead destination is not a read. It is a two-way choice the owner makes out loud,
   * and the planning manual refuses to build without them choosing explicitly. Live
   * 2026-09-12 the owner typed "website" and it was recorded PROPOSED / blot_proposed —
   * their own decision filed as Blot's guess — because the surrounding diagnosis had been
   * skipped. A later turn reading that field cannot tell it from something invented, so
   * it gets asked again.
   *
   * ⚠️ EVIDENCE, NOT ASSERTION. It only outranks the shared standing when the owner's own
   * words actually name it, checked against the transcript like every other quote gate.
   */
  if (leadDestination !== undefined) {
    const named = destinationNamedByOwner(leadDestination, transcript);
    patches.push({
      ...base,
      ...(named ? { status: STATUS.SETTLED, source: SOURCE.OWNER_STATED } : {}),
      name: "lead_destination",
      value: leadDestination ?? null,
    });
  }
  /**
   * Only when they actually moved it. An objective echoed back unchanged is not a
   * correction, and writing it would hand the cascade a reason to mark the budget stale
   * over a value nobody touched — the false alarm `sameValue` guards one level down, but
   * cheaper to simply not claim it.
   */
  if (objective !== undefined && objective !== null) {
    patches.push({
      ...base,
      name: "objective",
      value: normalizeObjective(objective),
      // Their word, so never merely proposed, whatever the outcome label says.
      status: STATUS.SETTLED,
      source: SOURCE.OWNER_CORRECTED,
    });
  }

  if (!patches.length) return { persisted: false, skipped: "nothing_settled" };

  return persistStrategyFields({
    supabase, userId, conversationId, conversation, productId, patches, nowIso,
  });
}

/**
 * What their own landing page already advertises, recorded as a proposal.
 *
 * ## ⚠️ DISCOVERY, NOT AN ASK — AND THE OFFER BEAT DEPENDS ON IT
 *
 * Nothing in the product has ever asked what promotion the owner already runs, so Blot
 * invented one inside the angles message and priced break-even against a discount nobody
 * confirmed. The honest place to find out is the page read we are already paying for: a
 * promo bar, a popup, a struck-through price are all right there.
 *
 * ⚠️ PROPOSED / BLOT_DERIVED, NEVER SETTLED. Seeing an offer on their site is not the
 * owner deciding this campaign should carry it — plenty of promotions are sitewide, or
 * stale, or deliberately not for cold traffic. It opens the offer rung with something
 * real to react to; the DECISION is still theirs and `confirm_offer` records it.
 *
 * ⚠️ AND IT NEVER OVERWRITES AN ANSWER. A second diagnosis on a campaign whose offer the
 * owner already settled must not knock it back to a proposal, which is why the caller
 * checks the status first and this refuses without that check being possible.
 */
export async function proposeOfferFromPage({
  supabase, userId, conversationId, conversation, productId, promotion, nowIso = null,
}) {
  const description = typeof promotion === "string" ? promotion.trim() : "";
  if (!description) return { persisted: false, skipped: "no_promotion" };

  return persistStrategyField({
    supabase, userId, conversationId, conversation,
    productId,
    name: "offer",
    value: {
      type: null,
      description,
      /**
       * ⚠️ NULL, AND NEVER A GUESS AT WHAT IT COSTS. The page says what the offer IS; it
       * does not say what it does to their margin. Filling this in from the wording ("20%
       * off, so 20 points") is the estimate-as-fact this whole beat exists to remove —
       * offerLadder marks a null cost as needing confirmation, which is the truth.
       */
      margin_impact_pct_points: null,
      aov_impact_pct: null,
      new_customers_only: null,
      applies_to_ad_index: null,
    },
    status: STATUS.PROPOSED,
    source: SOURCE.BLOT_DERIVED,
    /**
     * A proposal moves nothing downstream. The economics only go stale once somebody
     * DECIDES to run this, which is confirm_offer's write, not this one.
     */
    invalidates: [],
    nowIso,
  });
}
