/**
 * The one write path for the strategy document.
 *
 * ⚠️ THE MERGE CONTRACT IS COPIED FROM mergeDiagnosis ON PURPOSE, NOT BY ACCIDENT:
 * fresh-read-before-write, touching ONLY this key, so a parallel turn's metadata
 * survives. A chat turn writes several metadata keys from several tools, and a
 * read-modify-write over the WHOLE metadata object silently drops whichever write
 * landed in between. persistApprovedScenes and persistSharedAssetIds already hold this
 * same contract; this is the fourth, and they must not drift apart.
 *
 * Best-effort in every direction: a failure returns a discrete reason and never throws,
 * because a write failure must not lose the turn. ⚠️ But the CALLER must never treat a
 * failed write as agreement — a beat that ends on a save that did not happen is how an
 * owner gets asked to approve the thing they just approved.
 */

import { CAMPAIGN_STRATEGY_KEY, STATUS, SOURCE, INVALIDATES, emptyStrategy } from "./strategyShape";
import { applyStrategyPatch, reaffirmField } from "./applyStrategyPatch";

async function mergeStrategy({ supabase, userId, conversationId, conversation, mutate }) {
  if (!supabase || !userId || !conversationId) {
    return { persisted: false, skipped: "missing_args" };
  }

  const { data: fresh, error: readErr } = await supabase
    .from("conversations")
    .select("metadata")
    .eq("id", conversationId)
    .eq("user_id", userId)
    .maybeSingle();
  if (readErr || !fresh) return { persisted: false, skipped: "fresh_read_failed" };

  const freshMeta = fresh.metadata || {};
  const existing = (freshMeta[CAMPAIGN_STRATEGY_KEY] && typeof freshMeta[CAMPAIGN_STRATEGY_KEY] === "object")
    ? freshMeta[CAMPAIGN_STRATEGY_KEY]
    : null;

  const next = mutate(existing);
  if (!next) return { persisted: false, skipped: "no_change" };

  const nextMeta = { ...freshMeta, [CAMPAIGN_STRATEGY_KEY]: next };
  const { error: writeErr } = await supabase
    .from("conversations")
    .update({ metadata: nextMeta })
    .eq("id", conversationId)
    .eq("user_id", userId);
  if (writeErr) return { persisted: false, skipped: "write_failed" };

  // Mirror in memory so the rest of THIS turn reads what it just wrote. Without this a
  // tool that writes a field and a prompt block that renders it disagree within one turn.
  if (conversation && typeof conversation === "object") conversation.metadata = nextMeta;
  return { persisted: true, strategy: next, stale: staleAfter(existing, next) };
}

/**
 * Which fields this write knocked over. Returned so the CALLER can tell the owner in
 * the same breath — "that changes your break-even, here is the new number" — rather
 * than leaving a stale flag for some later turn to trip over silently.
 */
function staleAfter(before, after) {
  const was = before?.fields || {};
  const now = after?.fields || {};
  return Object.keys(now).filter(
    (k) => now[k]?.status === STATUS.STALE && was[k]?.status !== STATUS.STALE,
  );
}

/**
 * Record one decision.
 *
 * @param {string} args.name      a FIELDS key
 * @param {*} args.value          null is a legitimate settled value (no offer, full price)
 * @param {string} [args.status]  defaults to SETTLED
 * @param {string} args.source    SOURCE.*
 * @param {string} [args.ownerSaid] verbatim, when a person moved it
 */
export async function persistStrategyField({
  supabase, userId, conversationId, conversation,
  productId, name, value, status = STATUS.SETTLED, source = SOURCE.BLOT_DERIVED,
  ownerSaid = null, nowIso = null, invalidates = null, staleDetail = null,
}) {
  if (!productId) return { persisted: false, skipped: "no_product" };
  return mergeStrategy({
    supabase, userId, conversationId, conversation,
    mutate: (existing) => applyStrategyPatch(existing, {
      name, value, status, source, ownerSaid, productId, invalidates, staleDetail,
      nowIso: nowIso || new Date().toISOString(),
    }),
  });
}

/**
 * Order a batch so a field the owner just decided cannot be knocked stale by another
 * field in the SAME batch.
 *
 * ## ⚠️ THE DIAGNOSIS SETTLES FOUR DECISIONS IN ONE BREATH, AND ONE INVALIDATES ANOTHER
 *
 * `objective` invalidates `lead_destination`. The owner corrects the objective to LEADS
 * and names where leads are captured in the same sentence, so both arrive in one call.
 * Applied naively in argument order, the objective's cascade lands on a lead destination
 * that was written a moment earlier and marks it stale — and the next turn asks them
 * again about the thing they just answered. That is precisely the repetition the whole
 * beat overhaul exists to remove, reintroduced by the mechanism meant to prevent it.
 *
 * So anything invalidated by a sibling in this batch is written LAST. One hop is enough:
 * the graph has no deeper chain, and cascadeStale is deliberately non-transitive.
 */
function orderPatches(patches) {
  const names = new Set(patches.map((p) => p.name));
  const invalidatedHere = new Set();
  for (const p of patches) {
    for (const dep of INVALIDATES[p.name] || []) {
      if (names.has(dep)) invalidatedHere.add(dep);
    }
  }
  return [...patches].sort(
    (a, b) => (invalidatedHere.has(a.name) ? 1 : 0) - (invalidatedHere.has(b.name) ? 1 : 0),
  );
}

/**
 * Record several decisions in ONE write.
 *
 * ⚠️ NOT A LOOP OVER persistStrategyField, AND THE DIFFERENCE IS NOT ONLY SPEED. Each
 * call does its own fresh-read-modify-write, so four sequential calls are four chances
 * for a parallel write to land in between — and the later ones would then be building on
 * a row the earlier ones have already replaced. One read, one fold, one write.
 *
 * @param {Array} patches  [{ name, value, status, source, ownerSaid, invalidates, staleDetail }]
 */
export async function persistStrategyFields({
  supabase, userId, conversationId, conversation, productId, patches, nowIso = null,
}) {
  if (!productId) return { persisted: false, skipped: "no_product" };
  const list = (patches || []).filter((p) => p && p.name);
  if (!list.length) return { persisted: false, skipped: "no_patches" };
  const at = nowIso || new Date().toISOString();
  return mergeStrategy({
    supabase, userId, conversationId, conversation,
    mutate: (existing) => orderPatches(list).reduce(
      (doc, p) => applyStrategyPatch(doc, {
        status: STATUS.SETTLED,
        source: SOURCE.BLOT_DERIVED,
        ...p,
        productId,
        nowIso: at,
      }),
      existing,
    ),
  });
}

/**
 * Record the strategy's reasoning: the bet, and what it deliberately is not doing.
 *
 * Document-level rather than a field, because it describes the whole strategy and has no
 * lifecycle — a narration is never "stale", the decisions underneath it are. Creates the
 * document when none exists yet, so a build on a conversation that never wrote a field
 * still keeps its reasoning.
 */
export async function persistStrategyNarrative({
  supabase, userId, conversationId, conversation, productId, bet = null, restraints = [],
}) {
  if (!productId) return { persisted: false, skipped: "no_product" };
  const at = new Date().toISOString();
  return mergeStrategy({
    supabase, userId, conversationId, conversation,
    mutate: (existing) => {
      const base = (existing && existing.product_id === productId)
        ? existing
        : emptyStrategy({ productId, nowIso: at });
      return {
        ...base,
        // Only overwrite with something real: a build that produced no bet must not
        // erase the one the previous build wrote.
        bet: bet || base.bet || null,
        restraints: restraints.length ? restraints : (base.restraints || []),
        updated_at: at,
      };
    },
  });
}

/** The owner looked at a stale field and said it still stands. */
export async function persistReaffirm({
  supabase, userId, conversationId, conversation,
  productId, name, source = SOURCE.OWNER_AGREED, ownerSaid = null, nowIso = null,
}) {
  if (!productId) return { persisted: false, skipped: "no_product" };
  return mergeStrategy({
    supabase, userId, conversationId, conversation,
    mutate: (existing) => {
      if (!existing || existing.product_id !== productId) return null;
      return reaffirmField(existing, { name, source, ownerSaid, nowIso });
    },
  });
}
