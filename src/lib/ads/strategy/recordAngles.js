/**
 * The agreed angles, recorded — which is what ends the angles beat.
 *
 * ## ⚠️ NOTHING RECORDED THAT ANGLES WERE AGREED, SO THE BEAT NEVER ENDED
 *
 * Every other rung has a terminal artifact: the product anchors, the goal settles, the
 * pin gets written, the diagnosis stamps an outcome, the scenes stamp an approval. The
 * angles rung had none. It opened when the diagnosis settled and closed only when a
 * SCENE appeared, so between those two points nothing could tell Blot the angles were
 * done.
 *
 * Live 2026-09-11, conversation 261cf9f4: angles proposed at 22:14, again at 22:17, again
 * at 22:18. The owner's note was "seems to be stuck in the angle loop now". The record
 * shows no angles field and no scenes, which is exactly the state that loops.
 *
 * ## ⚠️ AND IT ENFORCES THE ORDER THE CONVERSATION KEPT GETTING WRONG
 *
 * In that same run the angles arrived four minutes BEFORE the buyer thesis was settled.
 * The guidance for that turn says to call the confirm tool and open the angles in one
 * message; Blot wrote the prose and skipped the tool, so the thesis and the awareness
 * stage were not on record when the angles were written — they turned up afterwards, and
 * the owner saw the buyer read appear twice.
 *
 * Requiring a thesis here makes that ordering structural instead of a prompt rule that
 * has already failed twice. It is a bounce with a one-call fix, not a hard block.
 *
 * ## The distinctness guard, restored
 *
 * proposeCreativePlan.js records that the cross-angle uniqueness guard was deleted with
 * the gated tool trio, and says "if the cross-angle unique angle_strategy guard is ever
 * wanted in the live path, re-add it there". It was never re-added, and `buyer_reason_map`
 * — the build field whose description reads "Proves no two angles share a reason" — is
 * still destructured and never referenced. So the rule has been a prompt instruction with
 * nothing behind it, and on 2026-09-10 Blot shipped two angles that were the same argument
 * and said so itself in the same message.
 *
 * A set of angles that tests one idea twice cannot teach anything, and that is a whole
 * campaign's spend. Measured here, once, before it is recorded.
 */

import { persistStrategyField } from "./persistStrategy";
import { SOURCE, STATUS } from "./strategyShape";
import { distinctiveWords } from "@/lib/ads/plan/offerMatchesAngle";

/** The four parts of the buyer thesis an angle can attack. */
export const THESIS_SLOTS = ["does_today", "believes", "friction", "trigger"];

/** How much word overlap between two buyer reasons counts as the same reason. */
const SAME_REASON_OVERLAP = 0.6;

function overlap(a, b) {
  const wa = new Set(distinctiveWords(a || ""));
  const wb = new Set(distinctiveWords(b || ""));
  if (!wa.size || !wb.size) return 0;
  let shared = 0;
  for (const w of wa) if (wb.has(w)) shared += 1;
  return shared / Math.min(wa.size, wb.size);
}

/**
 * Which angles are really the same bet.
 *
 * ⚠️ TWO AXES, BECAUSE EITHER ONE ALONE MISSES THE REAL CASE. Two angles can carry
 * different strategy labels and still sell the same benefit ("it looks good" as pain,
 * then as identity) — that cohort tests one hypothesis twice. And two angles can word a
 * reason differently while attacking the identical motivation. So both the declared
 * strategy and the stated reason have to be unique.
 *
 * @returns {Array<{a:number, b:number, on:string}>} empty when the set is clean
 */
export function findDuplicateAngles(angles = []) {
  const clashes = [];
  for (let i = 0; i < angles.length; i += 1) {
    for (let j = i + 1; j < angles.length; j += 1) {
      const A = angles[i];
      const B = angles[j];
      if (A?.angle_strategy && A.angle_strategy === B?.angle_strategy) {
        clashes.push({ a: i, b: j, on: "angle_strategy" });
        continue;
      }
      if (overlap(A?.buyer_reason, B?.buyer_reason) >= SAME_REASON_OVERLAP) {
        clashes.push({ a: i, b: j, on: "buyer_reason" });
      }
    }
  }
  return clashes;
}

/** Keep only what the record needs, in one shape. */
export function normalizeAngles(angles = []) {
  return (Array.isArray(angles) ? angles : []).map((a) => ({
    label: typeof a?.label === "string" ? a.label.trim() : null,
    buyer_reason: typeof a?.buyer_reason === "string" ? a.buyer_reason.trim() : null,
    hook: typeof a?.hook === "string" ? a.hook.trim() : null,
    angle_strategy: typeof a?.angle_strategy === "string" ? a.angle_strategy.trim() : null,
    awareness: typeof a?.awareness === "string" ? a.awareness.trim() : null,
    // Which part of the buyer thesis this angle attacks. The beat already asks Blot to
    // name it out loud; recording it is what lets a finished campaign be read back as
    // "the belief angle beat the friction angle".
    thesis_slot: THESIS_SLOTS.includes(a?.thesis_slot) ? a.thesis_slot : null,
  })).filter((a) => a.label);
}

/**
 * Record the agreed angle set.
 *
 * @returns {Promise<{recorded:boolean, reason?:string, clashes?:Array, angles?:Array}>}
 */
export async function recordAngles({
  supabase, userId, conversationId, conversation,
  productId, angles, ownerSaid = null, hasThesis = false,
}) {
  const normalized = normalizeAngles(angles);
  if (!normalized.length) return { recorded: false, reason: "no_angles" };

  /**
   * ⚠️ THE THESIS COMES FIRST, AND THIS IS WHERE THAT BECOMES TRUE RATHER THAN ADVISED.
   * An angle set written before anyone decided who the buyer is has nothing to be
   * derived from, which is precisely how a set of "distinct" angles turns out to be one
   * idea in three costumes.
   */
  if (!hasThesis) return { recorded: false, reason: "no_thesis" };

  const clashes = findDuplicateAngles(normalized);
  if (clashes.length) return { recorded: false, reason: "duplicate_angles", clashes, angles: normalized };

  const res = await persistStrategyField({
    supabase, userId, conversationId, conversation,
    productId, name: "angles", value: normalized,
    status: STATUS.SETTLED, source: SOURCE.OWNER_AGREED, ownerSaid,
  });

  if (!res.persisted) return { recorded: false, reason: res.skipped || "not_saved" };
  return { recorded: true, angles: normalized, stale: res.stale || [] };
}
