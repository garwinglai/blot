/**
 * A proposal the owner answered "yes" to is settled, whether or not a tool said so.
 *
 * ## ⚠️ THE HALF THAT WAS MISSING, AND WHY THE RUNG STILL LOOPED AFTER THE BACKFILL
 *
 * Recording the decision was only half the loop. `consult_budget_assessment` backfills
 * the objective it was handed, honestly, as PROPOSED — Blot picked it, nobody agreed to
 * it yet. But `wasAgreed` is what the goal rung closes on, and a PROPOSED field is not
 * agreed. So Blot recommended, the owner typed "yes", nothing upgraded the proposal, the
 * rung stayed open and Blot recommended again. Live 2026-09-12 that ran four times; the
 * owner reported it twice more after the backfill shipped.
 *
 * The upgrade was supposed to come from `set_campaign_goal`, and three live runs say it
 * does not fire. The pattern that works is in [[project_recorders_ride_on_visible_tools]]:
 * stop asking the model to record, and derive it. An affirmation is the one thing here
 * that needs no model cooperation at all — it is in the transcript, and the same helper
 * every confirm tool already gates on reads it.
 *
 * ## ⚠️ EXACTLY ONE OPEN PROPOSAL, OR THIS DOES NOTHING
 *
 * A beat names ONE open decision, so when one field is proposed there, "yes" can only
 * mean that one. Two proposals on the same beat and a bare "yes" is genuinely ambiguous
 * — the diagnosis rung alone carries four fields — and settling both would put words in
 * the owner's mouth on a decision they never saw stated. Those keep their confirm tool,
 * which shows them the whole read before it records anything.
 *
 * This is deliberately NOT a replacement for the confirm tools. It is the floor under
 * them: the rung closes on the owner's actual answer even when the tool is skipped.
 */

import { FIELDS, STATUS, SOURCE } from "./strategyShape";
import { readField } from "./readStrategy";
import { persistReaffirm } from "./persistStrategy";

/** Every strategy field whose decision belongs to this beat. */
export function fieldsForBeat(beat) {
  if (!beat) return [];
  return Object.keys(FIELDS).filter((name) => FIELDS[name].beat === beat);
}

/** The proposals standing on this beat, waiting for an answer. */
export function proposalsOnBeat(doc, beat) {
  return fieldsForBeat(beat).filter((name) => readField(doc, name).status === STATUS.PROPOSED);
}

/**
 * The ONE field a bare "yes" on this beat can settle, or null.
 *
 * Null covers both "nothing is proposed" and "too many are" — see the header. The caller
 * never has to know which, because the answer is the same: leave it to the tool.
 */
export function fieldAnAffirmationSettles(doc, beat) {
  const open = proposalsOnBeat(doc, beat);
  return open.length === 1 ? open[0] : null;
}

/**
 * Settle the standing proposal, if there is exactly one and the owner just agreed.
 *
 * ⚠️ THE CALLER MUST NOT TREAT A FAILED WRITE AS AGREEMENT — persistStrategy's contract.
 * `settled` is the name only when the row really changed, so a beat re-resolved on this
 * result can never close on a write that did not land.
 *
 * @returns {Promise<{settled: string|null, reason: string}>}
 */
export async function settleAffirmedProposal({
  supabase, userId, conversationId, conversation, productId,
  doc, beat, affirmed, ownerSaid = null, nowIso = null,
}) {
  if (!affirmed) return { settled: null, reason: "not_affirmed" };
  if (!productId) return { settled: null, reason: "no_product" };

  const name = fieldAnAffirmationSettles(doc, beat);
  if (!name) {
    return {
      settled: null,
      reason: proposalsOnBeat(doc, beat).length > 1 ? "ambiguous" : "nothing_proposed",
    };
  }

  const res = await persistReaffirm({
    supabase, userId, conversationId, conversation, productId,
    name,
    /**
     * ⚠️ OWNER_AGREED, NEVER OWNER_STATED. They said yes to Blot's pick; they did not
     * arrive with it. The distinction is what lets the diagnosis restate the decision
     * back for correction instead of quoting it at them as their own idea, and an
     * origin recorded wrong is a thing the owner has already caught once.
     */
    source: SOURCE.OWNER_AGREED,
    ownerSaid,
    nowIso,
  }).catch(() => null);

  return res?.persisted
    ? { settled: name, reason: "affirmed" }
    : { settled: null, reason: res?.skipped || "write_failed" };
}
