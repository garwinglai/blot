/**
 * The campaign diagnosis — the one grounded read that sits between the budget and
 * the angles, and the state that proves it happened.
 *
 * ## What this beat is for
 *
 * Blot used to price a campaign and then propose angles, with nothing in between. It
 * never said out loud what the landing page actually is, what the pixel actually
 * records, which objective it committed to and why, who the ads are written for, or
 * whether an offer belongs. That read IS the thing an agency sells, and its absence
 * is why campaign planning felt like a form with a personality rather than a
 * strategist.
 *
 * ## Why it lives on the CONVERSATION, and only on the conversation
 *
 * The same reason approved scenes do (see approvedScenes.js): at this point in the
 * flow there is no `campaign_plans` row and no cohort, so there is nowhere else to
 * put it. A jsonb key on `conversations.metadata` also means NO MIGRATION — which
 * matters more here than usual, because migrations in this repo do not reliably reach
 * production and a beat gated on a column that does not exist would wedge planning
 * for every account.
 *
 * ## ⚠️ THE FACTS AND THE AGREEMENT ARE WRITTEN AT DIFFERENT TIMES, BY DIFFERENT TOOLS
 *
 * `diagnose_campaign` writes the FACTS half and stamps `proposed_at`. It cannot stamp
 * agreement, because at that moment nobody has agreed to anything — the owner has not
 * even read it yet. `confirm_campaign_diagnosis` stamps `settled_at` on the turn they
 * answer. Two writes, because collapsing them into one is how a record comes to claim
 * an approval that never happened.
 *
 * ## Three ways off the rung, and only one of them trusts the model
 *
 *   1. `settled_at` via confirm — approved, corrected, OR skipped. Declining has to
 *      end the rung in STATE, not merely in prose, or the next turn re-proposes and
 *      the owner is asked to approve a thing they just declined.
 *   2. `bypassed_at`, stamped by propose_ad_scenes when the conversation ran past this
 *      beat anyway. Never `approved_at`: the record must never claim agreement it did
 *      not get.
 *   3. The bounded hold below.
 *
 * ⚠️ THE BOUNDED HOLD IS NOT OPTIONAL. `confirm_ad_scenes` has a documented failure
 * where Blot announces an approval in prose and never calls the tool. If that happens
 * here with no floor, the owner is held on this rung forever, re-reading a diagnosis
 * they already agreed to. Two user turns past the proposal releases to the angles with
 * the record honestly marked proposed-not-agreed.
 *
 * Pure except for the two persist functions.
 */

export const CAMPAIGN_DIAGNOSIS_KEY = "campaign_diagnosis";

/**
 * How many of the owner's own turns may pass after a proposal before the rung
 * releases itself. Two, not one: one is the turn they answer on, and releasing on
 * that turn would record a diagnosis as unagreed on the very message agreeing to it.
 */
export const DIAGNOSIS_HOLD_TURNS = 2;

const OUTCOMES = new Set(["approved", "corrected", "skipped"]);

/** Count the owner's own messages. The hold is measured in THEIR turns, not ours. */
export function countUserTurns(history) {
  return (history || []).filter((m) => m?.role === "user").length;
}

/**
 * Read the diagnosis for the product currently in scope, or null.
 *
 * ⚠️ SCOPED BY PRODUCT, like the economics pin. Switching products invalidates the
 * read — a page audit, an awareness call and an offer proposal for product A say
 * nothing about product B, and carrying them over would have Blot cite a landing page
 * it never opened for the thing it is now selling.
 */
export function readCampaignDiagnosis(conversation, { productId } = {}) {
  const record = conversation?.metadata?.[CAMPAIGN_DIAGNOSIS_KEY];
  if (!record || typeof record !== "object") return null;
  if (!productId || record.product_id !== productId) return null;
  if (!record.proposed_at) return null;
  return record;
}

/** Has this rung ended, by any of the three routes? */
export function diagnosisSettled(diagnosis) {
  return Boolean(diagnosis?.settled_at || diagnosis?.bypassed_at);
}

/**
 * The self-release. True once the owner has taken DIAGNOSIS_HOLD_TURNS turns since
 * the proposal without the confirm tool ever firing.
 *
 * Returns false when there is no proposal or no recorded turn count, so a malformed
 * record holds the beat rather than skipping it — the failure that costs a re-read is
 * cheaper than the one that skips the strategy silently.
 */
export function diagnosisHeldTooLong(diagnosis, { userTurnCount } = {}) {
  if (!diagnosis?.proposed_at || diagnosisSettled(diagnosis)) return false;
  const at = Number(diagnosis.user_turns_at_proposal);
  const now = Number(userTurnCount);
  if (!Number.isFinite(at) || !Number.isFinite(now)) return false;
  return now - at >= DIAGNOSIS_HOLD_TURNS;
}

/**
 * Whether the angles may cite this diagnosis as agreed.
 *
 * A diagnosis that released itself, or that propose_ad_scenes walked past, is a
 * diagnosis Blot may USE and may not ATTRIBUTE. "We agreed to target problem-aware
 * buyers" is a false sentence when nobody agreed to anything, and it is exactly the
 * kind of false sentence that costs an owner's trust the moment they notice it.
 */
export function diagnosisWasAgreed(diagnosis) {
  return Boolean(diagnosis?.settled_at) && OUTCOMES.has(diagnosis?.outcome);
}

/**
 * Merge a patch onto the diagnosis key without clobbering siblings.
 *
 * Fresh-read-before-write, touching ONLY this key, so a parallel turn's metadata
 * survives — the same contract as persistApprovedScenes and persistSharedAssetIds.
 * Best-effort: any failure returns { persisted: false } with a discrete reason and
 * never throws, because a write failure must not lose the turn. But note that the
 * CALLER must not treat a failed write as agreement, or the rung would end on a
 * save that did not happen.
 */
async function mergeDiagnosis({ supabase, userId, conversationId, conversation, patch }) {
  if (!supabase || !userId || !conversationId) return { persisted: false, skipped: "missing_args" };
  if (!patch || (typeof patch !== "object" && typeof patch !== "function")) {
    return { persisted: false, skipped: "no_patch" };
  }

  const { data: fresh, error: readErr } = await supabase
    .from("conversations")
    .select("metadata")
    .eq("id", conversationId)
    .eq("user_id", userId)
    .maybeSingle();
  if (readErr || !fresh) return { persisted: false, skipped: "fresh_read_failed" };

  const freshMeta = fresh.metadata || {};
  const existing = (freshMeta[CAMPAIGN_DIAGNOSIS_KEY] && typeof freshMeta[CAMPAIGN_DIAGNOSIS_KEY] === "object")
    ? freshMeta[CAMPAIGN_DIAGNOSIS_KEY]
    : {};
  // A patch may be a FUNCTION of what is already there — the bounded hold has to know
  // whether a proposal is already open, and it can only learn that from the fresh row.
  const resolved = typeof patch === "function" ? patch(existing) : patch;
  if (!resolved || typeof resolved !== "object") return { persisted: false, skipped: "no_patch" };
  const nextMeta = { ...freshMeta, [CAMPAIGN_DIAGNOSIS_KEY]: { ...existing, ...resolved } };

  const { error: writeErr } = await supabase
    .from("conversations")
    .update({ metadata: nextMeta })
    .eq("id", conversationId)
    .eq("user_id", userId);
  if (writeErr) return { persisted: false, skipped: "write_failed" };


  // Mirror in memory so the rest of THIS turn sees what it just wrote.
  if (conversation && typeof conversation === "object") conversation.metadata = nextMeta;
  return { persisted: true, record: nextMeta[CAMPAIGN_DIAGNOSIS_KEY] };
}

/**
 * Write the facts half. Called by diagnose_campaign, before the owner has seen a word
 * of it — so this deliberately stamps `proposed_at` and NOTHING that implies assent.
 *
 * Replaces rather than merges the substantive fields: a re-proposal on a fresh read
 * must not leave a stale page verdict or a stale refusal list underneath it.
 */
export async function persistDiagnosisFacts({
  supabase, userId, conversationId, conversation,
  productId, facts, mustNotClaim, firstCampaign, proposedAtIso, userTurnCount,
}) {
  if (!productId) return { persisted: false, skipped: "no_product" };
  return mergeDiagnosis({
    supabase, userId, conversationId, conversation,
    patch: (existing) => {
      /**
       * ⚠️ THE HOLD CLOCK MUST NOT RESET ON A RE-PROPOSAL, OR THE RUNG NEVER ENDS.
       *
       * The bounded hold exists because the confirm tool can fail to fire, and it
       * measures TWO of the owner's turns from the proposal. But this function was
       * re-stamping both `proposed_at` and `user_turns_at_proposal` on every call, and
       * the beat guidance tells Blot to call diagnose_campaign first thing on a
       * diagnosis turn. So the loop closed on itself: beat says diagnosis → tool runs →
       * clock resets to now → next turn the beat still says diagnosis. Forever.
       *
       * Live 2026-09-11, conversation fe21f5f8: FOUR diagnosis deliveries in a row, and
       * the surviving record claims it was proposed at user turn seven. The owner was
       * told "I read your landing page and your pricing" four times and heard about
       * Meta's fifty conversions in three consecutive messages.
       *
       * So an OPEN proposal keeps its original clock. The facts still replace — a fresh
       * read must not leave a stale page verdict underneath it — but the countdown runs
       * from when the owner FIRST saw a diagnosis, which is what it was always meant to
       * measure.
       *
       * ⚠️ A DIFFERENT PRODUCT IS A DIFFERENT DIAGNOSIS. Switching products invalidates
       * the read entirely, so that genuinely does start a new clock.
       */
      const sameProduct = existing?.product_id === productId;
      const stillOpen = Boolean(existing?.proposed_at)
        && !existing?.settled_at
        && !existing?.bypassed_at;
      const keepClock = sameProduct && stillOpen;
      const turns = Number.isFinite(Number(userTurnCount)) ? Number(userTurnCount) : null;

      return {
        product_id: productId,
        proposed_at: keepClock ? existing.proposed_at : proposedAtIso,
        user_turns_at_proposal: keepClock ? existing.user_turns_at_proposal : turns,
        facts: facts || null,
        must_not_claim: Array.isArray(mustNotClaim) ? mustNotClaim : [],
        first_campaign: Boolean(firstCampaign),
        // Explicitly cleared: a re-proposal reopens the rung. Leaving a previous
        // settlement in place would let a stale yes approve a read it never saw.
        // ⚠️ These clear even when the clock is kept: the facts are new, so any
        // settlement attached to the OLD facts no longer describes what is on screen.
        settled_at: null,
        outcome: null,
        bypassed_at: null,
      };
    },
  });
}

/**
 * Stamp the owner's answer. Called by confirm_campaign_diagnosis on ALL THREE
 * outcomes, including "skipped" — see the header on why declining has to be recorded.
 */
export async function settleCampaignDiagnosis({
  supabase, userId, conversationId, conversation,
  outcome, awareness, offer, objective, leadDestination, buyerThesis, ownerSaid, settledAtIso,
}) {
  if (!OUTCOMES.has(outcome)) return { persisted: false, skipped: "bad_outcome" };
  return mergeDiagnosis({
    supabase, userId, conversationId, conversation,
    patch: {
      settled_at: settledAtIso,
      outcome,
      // Only overwrite what the owner actually moved. `undefined` means "they said
      // nothing about this", which is different from null ("they cleared it").
      ...(awareness !== undefined ? { awareness } : {}),
      ...(offer !== undefined ? { offer } : {}),
      ...(objective !== undefined ? { objective } : {}),
      ...(leadDestination !== undefined ? { lead_destination: leadDestination } : {}),
      // The reasoning the angles derive from. Persisted because a thesis that lives
      // only in a tool result is gone by the turn the angles are written — which is the
      // exact turn it exists to constrain.
      ...(buyerThesis !== undefined ? { buyer_thesis: buyerThesis } : {}),
      ...(ownerSaid ? { owner_said: String(ownerSaid).slice(0, 500) } : {}),
    },
  });
}

/**
 * Record that the conversation moved past this beat without an answer.
 *
 * ⚠️ NEVER STAMPS settled_at OR outcome. This is the honest half of releasing the
 * rung: the beat is over, and the record says plainly that nobody agreed to it.
 */
export async function bypassCampaignDiagnosis({
  supabase, userId, conversationId, conversation, bypassedAtIso,
}) {
  return mergeDiagnosis({
    supabase, userId, conversationId, conversation,
    patch: { bypassed_at: bypassedAtIso },
  });
}
