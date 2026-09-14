/**
 * Economics pin — the ONE projected cost-per-sale a conversation commits to.
 *
 * The projected CPA is the expensive, engine-variable number: the chat budget
 * advisor and the plan's cascade estimate it differently (different loaders,
 * different sources), so without a shared commitment they hand out different
 * "cost per sale" — and therefore different learning-phase budgets — within a
 * single conversation. That was the $150-vs-$208 bug the user reported.
 *
 * The fix mirrors pixel pinning: pin the projection at FIRST surfacing.
 * Whichever surface computes economics first writes it to
 * conversation.metadata.economics_pin, and every later surface reads it
 * verbatim. Order-independent — chat-before-plan and plan-before-chat both
 * converge on one number.
 *
 * What is NOT pinned: break-even, target CPA, and the recommended daily
 * budget. Those are pure functions of current AOV + margin + offer (via
 * mathHelpers), so every surface derives them identically on its own — only
 * the market projection needs a commitment.
 *
 * Scope: a pin applies only while the product and objective are unchanged.
 * Pick a different product or objective and the pin is stale; the next surface
 * recomputes and re-pins. We only pin when a product is in scope — a bare
 * "what's a good ROAS" chat question with no product stays ephemeral.
 */

/**
 * Normalize an objective to the Blot short form for scope comparison, so a
 * pin written as "SALES" matches a read keyed on "OUTCOME_SALES".
 */
function normalizeObjective(objective) {
  if (!objective || typeof objective !== "string") return null;
  return objective.replace(/^OUTCOME_/, "").toUpperCase();
}

/**
 * Build the normalized pin object. Returns null when there's nothing worth
 * pinning (no product in scope, or no usable projection).
 *
 * @param {Object} p
 * @param {string|null} p.productId
 * @param {string|null} p.objective
 * @param {string|null} [p.objectiveOrigin]     "user_stated" | "blot_inferred" — HOW the
 *   objective got here. Recorded because the objective used to arrive as a zod
 *   `.default("SALES")` on consult_budget_assessment: a pick nobody made, that the
 *   pin then persisted as though someone had. The diagnosis beat states this back
 *   to the owner, and it can only do that honestly if the pin knows the difference.
 * @param {number} p.projectedCpaCents          Midpoint CPA, cents
 * @param {{low:number,mid:number,high:number}} p.projectedRangeCents
 * @param {string|null} [p.projectedSource]      Provenance label
 * @param {string|null} [p.projectedConfidence]  "high"|"moderate"|"low"
 * @param {string} p.engine                      Which surface computed it first
 * @param {string} p.pinnedAtIso                 ISO timestamp (caller supplies — keeps this pure)
 * @returns {Object|null}
 */
export function buildEconomicsPin({
  productId,
  objective,
  objectiveOrigin = null,
  projectedCpaCents,
  projectedRangeCents,
  projectedSource = null,
  projectedConfidence = null,
  engine,
  pinnedAtIso,
}) {
  if (!productId) return null;
  if (!(projectedCpaCents > 0)) return null;
  const range = projectedRangeCents || {};
  if (!(range.mid > 0)) return null;
  return {
    product_id: productId,
    objective: normalizeObjective(objective),
    // Only the two honest values. Anything else (including a missing origin from an
    // older pin) reads as null, which the diagnosis treats as "we do not know how
    // this objective got here" rather than quietly claiming the owner chose it.
    objective_origin: objectiveOrigin === "user_stated" || objectiveOrigin === "blot_inferred"
      ? objectiveOrigin
      : null,
    projected_cpa_cents: projectedCpaCents,
    projected_cpa_range_cents: {
      low: Number.isFinite(range.low) ? range.low : Math.round(range.mid * 0.8),
      mid: range.mid,
      high: Number.isFinite(range.high) ? range.high : Math.round(range.mid * 1.2),
    },
    projected_source: projectedSource,
    projected_confidence: projectedConfidence,
    engine: engine || null,
    pinned_at: pinnedAtIso || null,
  };
}

/**
 * Read a valid pin for the current product + objective, or null.
 *
 * @param {Object} conversation - the conversation row (needs .metadata)
 * @param {Object} scope
 * @param {string|null} scope.productId
 * @param {string|null} scope.objective
 * @returns {Object|null} the pin when product + objective match; null otherwise
 */
export function readEconomicsPin(conversation, { productId, objective } = {}) {
  const pin = conversation?.metadata?.economics_pin;
  if (!pin || typeof pin !== "object") return null;
  if (!productId || pin.product_id !== productId) return null;
  // Objective scope: a pin with no objective matches anything (legacy / broad);
  // otherwise both must normalize equal.
  if (pin.objective && normalizeObjective(objective) !== pin.objective) return null;
  if (!(pin.projected_cpa_range_cents?.mid > 0)) return null;
  return pin;
}

/**
 * Persist the pin onto conversation.metadata.economics_pin without clobbering
 * sibling metadata (working_draft, strategist_cache). Re-reads metadata fresh
 * before writing because the caller's snapshot may be cache-served and stale,
 * and a parallel working_draft write in the same turn shouldn't be lost.
 *
 * Fire-and-forget safe: swallows errors (a failed pin write just means the
 * next surface recomputes and re-pins — no correctness loss, only a possible
 * repeat of the estimate).
 */
export async function persistEconomicsPin({ supabase, conversationId, userId, pin }) {
  if (!supabase || !conversationId || !pin) return;
  try {
    const { data: row } = await supabase
      .from("conversations")
      .select("metadata")
      .eq("id", conversationId)
      .eq("user_id", userId)
      .maybeSingle();
    const baseMeta = (row?.metadata && typeof row.metadata === "object") ? row.metadata : {};
    await supabase
      .from("conversations")
      .update({ metadata: { ...baseMeta, economics_pin: pin } })
      .eq("id", conversationId)
      .eq("user_id", userId);
  } catch (err) {
    console.warn("[economicsPin] persist failed (non-fatal):", err?.message || err);
  }
}
