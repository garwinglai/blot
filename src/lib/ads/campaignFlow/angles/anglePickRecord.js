/**
 * The arguments the owner chose to test, decided BEFORE a single ad is written.
 *
 * ⚠️ THIS STEP EXISTS BECAUSE THE ADS STEP WAS DECIDING THE ARGUMENT AND THE EXECUTION IN
 * ONE BREATH, AND THE OWNER ONLY GOT TO JUDGE THE RESULT. Live 2026-09-23: `propose_ad_angles`
 * wrote four ads, art-directed four pictures, failed `checkAngles`, and did the whole thing
 * again — three drafts of ad 0, every one of them inventing a spend figure, 115 seconds in
 * one tool call and six and a half minutes on the turn. All of that work was spent arguing
 * about executions of angles nobody had agreed on yet.
 *
 * So the argument is settled first, cheaply, in chat (owner call 2026-10-28): Blot talks the
 * angles through, the owner steers and chooses, and choose_campaign_angles records the ones
 * chosen here. Only then are ads written, one per chosen angle.
 *
 * Versioned: a new choice is a new version, and offeredBefore reads the labels across chats.
 * Scoped to one product, like every other campaign record.
 */
import { mergeConversationKey } from "../mergeConversationKey";

export const CAMPAIGN_ANGLE_PICK_KEY = "campaign_angle_pick";
export const ANGLE_PICK_RECORD_VERSION = 1;
const KEEP_VERSIONS = 5;

const normalize = (text) => String(text || "").trim().toLowerCase().replace(/[.!,]+$/, "");

export function readAnglePickRecord(conversation, { productId } = {}) {
  const record = conversation?.metadata?.[CAMPAIGN_ANGLE_PICK_KEY];
  if (!record || record.version !== ANGLE_PICK_RECORD_VERSION) return null;
  if (productId && record.product_id !== productId) return null;
  return record;
}

/** The set of options currently on the table, or null before any have been put up. */
export function currentAngleOptions(record) {
  if (!record?.versions?.length) return null;
  return record.versions.find((v) => v.n === record.current) || record.versions.at(-1);
}

/**
 * ⚠️ CHOSEN MEANS CHOSEN FROM *THIS* VERSION. Asking for a different set reopens the step,
 * the same way a rewritten ad reopens the owner's go in `anglesRecord`. Picking from a list
 * that has since been replaced would send the ads step arguments the owner never saw.
 */
export const anglePickSettled = (record) =>
  Boolean(record?.chosen_at && record.chosen_version === record.current && record.chosen?.length);

/** The angles to execute, or [] while nothing is settled. */
export const chosenAngles = (record) => (anglePickSettled(record) ? record.chosen || [] : []);

/** Options matched by label, loosely, so "the agency one" can be resolved upstream by name. */
export function optionsByLabel(record) {
  const options = currentAngleOptions(record)?.options || [];
  return new Map(options.map((o) => [normalize(o.label), o]));
}

export async function persistAngleOptions({
  supabase, userId, conversationId, conversation, productId, options, buyerRead = null, heard = null, changeSummary = null, nowIso,
}) {
  const at = nowIso || new Date().toISOString();
  return mergeConversationKey({
    supabase, userId, conversationId, conversation, key: CAMPAIGN_ANGLE_PICK_KEY,
    mutate: (existing) => {
      const prior = existing?.version === ANGLE_PICK_RECORD_VERSION && existing.product_id === productId ? existing : null;
      const n = (prior?.current || 0) + 1;
      return {
        version: ANGLE_PICK_RECORD_VERSION,
        product_id: productId,
        current: n,
        versions: [...(prior?.versions || []), { n, at, options, buyer_read: buyerRead, heard, change_summary: changeSummary }].slice(-KEEP_VERSIONS),
        // A new set of options is a new question, so any earlier answer stops counting.
        chosen_at: null,
        chosen_version: null,
        chosen: [],
        chosen_by: null,
        owner_said: null,
      };
    },
  });
}

/**
 * The angles to run, settled.
 *
 * `chosenBy` records whether the owner picked them or handed it back, because the two mean
 * different things later: an angle Blot chose for itself is one the owner never argued for,
 * and a losing test of it says less than a losing test of one they asked for.
 */
export async function markAnglesChosen({
  supabase, userId, conversationId, conversation, chosen, chosenBy = "owner", ownerSaid = null, nowIso,
}) {
  if (!chosen?.length) return { persisted: false, skipped: "nothing_chosen" };
  return mergeConversationKey({
    supabase, userId, conversationId, conversation, key: CAMPAIGN_ANGLE_PICK_KEY,
    mutate: (existing) => (existing?.version === ANGLE_PICK_RECORD_VERSION && existing.current
      ? {
        ...existing,
        chosen_at: nowIso || new Date().toISOString(),
        chosen_version: existing.current,
        chosen,
        chosen_by: chosenBy,
        owner_said: ownerSaid || null,
      }
      : null),
  });
}
