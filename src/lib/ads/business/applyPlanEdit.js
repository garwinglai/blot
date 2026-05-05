/**
 * applyPlanEdit — bridge between PlanEditApprovalCard's flat changes array and the
 * existing PATCH /api/plans/[id] route used by usePlan().updatePlan().
 *
 * Responsibilities (pure, no side effects):
 *  1. Convert flat [{ field: "schedule.duration_days", new_value: 21 }] into a
 *     nested updates object the PATCH route can shallow-merge.
 *  2. Compute the right `regenerate` flags based on which fields changed, so the
 *     rationale ledger and viability stay fresh after the edit.
 *  3. When the user picked their own value over Blot's recommendation, build a
 *     user_overrides[] entry to record the preference signal for future-Blot.
 */

const REGEN_RULES = {
  budget_cents: ["budget", "decision_whys", "learning_phase", "structure"],
  budget_period: ["budget", "decision_whys", "learning_phase"],
  "schedule.duration_days": ["budget", "decision_whys", "learning_phase"],
  objective: ["goal", "budget", "decision_whys", "learning_phase", "structure"],
  // audience.type triggers structure regen so switching from "mixed" to "cold"
  // actually removes the retention ad set (and re-fires viability/budget math
  // against the new ad set count). Without "structure" the field changed but
  // the retention ad set stayed, leaving viability stuck on the old shape.
  "audience.type": ["decision_whys", "learning_phase", "structure"],
  "audience.description": ["decision_whys"],
  "creative_direction.angles": ["decision_whys"],
  "creative_direction.tone": [],
  "creative_direction.key_messages": [],
  "success_metrics.target_roas": ["budget", "decision_whys"],
  "success_metrics.target_cpa_cents": ["budget", "decision_whys"],
  "success_metrics.kpis": [],
  margin_percent: ["budget", "decision_whys"],
  product_focus: [],
  campaign_name: [],
  hypothesis: [],
  rationale: [],
};

/**
 * Build the PATCH payload from a list of changes.
 *
 * @param {Object} args
 * @param {Array<{field: string, new_value: any, user_reason?: string}>} args.changes - Card's changes array
 * @param {Object} [args.evaluation] - The evaluator output (used to detect overrides)
 * @param {boolean} [args.useBlotVersion] - True if user clicked "Apply Blot's version"
 * @returns {{ updates: Object, regenerate: string[] }}
 */
export function buildPlanEditPayload({ changes, evaluation, useBlotVersion = false }) {
  const updates = {};
  const regenerateSet = new Set();

  // Convert flat changes to nested updates
  for (const c of changes) {
    setNested(updates, c.field, c.new_value);
    const fieldRegen = REGEN_RULES[c.field] || [];
    fieldRegen.forEach((flag) => regenerateSet.add(flag));
  }

  // Build the user_overrides entries to APPEND server-side. The PATCH route
  // reads the existing array and appends atomically — never compute the merged
  // array client-side, because two rapid edits would both read a stale SWR
  // snapshot and the second would overwrite the first's append.
  if (!useBlotVersion && evaluation?.recommendation?.changes) {
    const overridesToAppend = [];
    for (const c of changes) {
      const subst = evaluation.recommendation.changes.find(
        (rc) => rc.field === c.field && rc.isBlotSubstitution
      );
      if (subst) {
        overridesToAppend.push({
          timestamp: new Date().toISOString(),
          field: c.field,
          blot_recommended: subst.value,
          user_chose: c.new_value,
          user_reason: c.user_reason || null,
        });
      }
    }
    if (overridesToAppend.length > 0) {
      updates._user_overrides_append = overridesToAppend;
    }
  }

  return {
    updates,
    regenerate: Array.from(regenerateSet),
  };
}

function setNested(obj, path, value) {
  const keys = path.split(".");
  const lastKey = keys.pop();
  let cursor = obj;
  for (const k of keys) {
    if (cursor[k] == null || typeof cursor[k] !== "object") cursor[k] = {};
    cursor = cursor[k];
  }
  cursor[lastKey] = value;
  return obj;
}
