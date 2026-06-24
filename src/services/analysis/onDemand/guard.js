/**
 * Analyzer — step 3: guard (the deterministic safety net). See BLOT-ANALYSIS-DESIGN.md.
 *
 * The LLM is trusted for judgment, not for safety. This filters its recommendations
 * down to ones that are valid and executable GIVEN the facts, and resolves each
 * target ref to a real Meta id. These are the moves that cost money if the model
 * gets them wrong, so they are code, not prose.
 */

import { MIN_IMPRESSIONS } from "./gatherFacts";
import { mapActionSeverity } from "@/services/analysis/lifecycleUpsert";

// The executable action vocabulary (matches the lifecycle_actions CHECK + the
// reason() prompt). action_type is a free string in the schema now, so the guard
// is the gate: anything outside this set is dropped before it can hit the DB.
const VALID_ACTIONS = new Set([
  "scale_budget", "reduce_budget", "kill_ad", "kill_adset",
  "refresh_creative", "promote_winner",
]);
const ENTITY_REQUIRED_ACTIONS = new Set(["kill_ad", "kill_adset"]);
// Live spend/kill moves: incoherent on a campaign that isn't live (ended → it's a
// retrospective) and unsafe on thin data.
const HARD_ACTIONS = new Set(["scale_budget", "reduce_budget", "kill_ad", "kill_adset", "promote_winner"]);
// Spend-UP moves: never on a revenue campaign whose profit we can't confirm (no
// margin/target). Scaling or amplifying a "winner" that might be losing money is
// the exact mistake the link-product step exists to stop. Cuts stay allowed.
const SCALE_UP_ACTIONS = new Set(["scale_budget", "promote_winner"]);
const URGENCY_SEVERITY = { now: "warning", soon: "watch", monitor: "info" };

/**
 * @param {Array} recs - reason() recommendations [{ action_type, target_ref, why, confidence, urgency }]
 * @param {object} facts - gatherFacts() output
 * @param {string} metaCampaignId
 * @returns {Array} persistence-shaped actions for upsertLifecycleResults
 */
export function guardRecommendations(recs = [], facts, metaCampaignId) {
  const adsets = facts.ad_sets || [];
  const ads = facts.ads || [];
  // Not live (thin data, ended, or dormant) → no live spend/kill actions. A dormant
  // campaign (ACTIVE but not spending) needs a relaunch decision, not a budget/kill
  // move against months-old delivery.
  const noHardActions =
    facts.status !== "ok" || facts.campaign_state === "ended" || facts.campaign_state === "dormant";
  // Profit unconfirmed (revenue campaign, no margin/target) → no spend-up.
  const econ = facts.economics || {};
  const profitUnconfirmed = !!econ.revenue && econ.profitable == null;
  // A campaign that isn't delivering has no fire to put out today — cap "now" to
  // "soon" so a dormant/ended report never shows an URGENT badge on a relaunch move.
  const notDelivering = facts.campaign_state === "dormant" || facts.campaign_state === "ended";
  const seen = new Set();
  const out = [];

  for (const r of recs) {
    if (!VALID_ACTIONS.has(r.action_type)) continue; // unknown/hallucinated action → drop
    if (noHardActions && HARD_ACTIONS.has(r.action_type)) continue;
    if (profitUnconfirmed && SCALE_UP_ACTIONS.has(r.action_type)) continue;

    let entityType = "campaign";
    let entityId = metaCampaignId;
    let targetEntity = null;

    if (r.target_ref) {
      const [kind, idxStr] = String(r.target_ref).split(":");
      const idx = Number.parseInt(idxStr, 10);
      const pool = kind === "adset" ? adsets : kind === "ad" ? ads : null;
      targetEntity = pool && Number.isInteger(idx) ? pool[idx] : null;
      if (kind === "adset" || kind === "ad") {
        if (!targetEntity?.id) continue; // unresolvable / hallucinated target → drop
        entityType = kind === "adset" ? "adset" : "ad";
        entityId = targetEntity.id;
      }
    }

    // Action / entity coherence.
    if (r.action_type === "kill_ad" && entityType !== "ad") continue;
    if (r.action_type === "kill_adset" && entityType !== "adset") continue;
    if (ENTITY_REQUIRED_ACTIONS.has(r.action_type) && !targetEntity) continue;

    // Per-entity significance: don't kill an ad that hasn't been seen enough.
    if (r.action_type === "kill_ad" && (targetEntity?.impressions || 0) < MIN_IMPRESSIONS) continue;

    // Money safety: never kill an entity Meta is still LEARNING on — pausing resets
    // the learning phase and burns the spend already invested. The model is told this
    // too (the best-practices policy), but a money-losing miss must be 0%, not rare.
    if (r.action_type === "kill_adset" && targetEntity?.isLearning) continue;
    if (r.action_type === "kill_ad") {
      const parent = adsets.find((as) => as.ref === targetEntity?.adset_ref);
      if (parent?.isLearning) continue;
    }

    const dedupeKey = `${entityType}:${entityId}:${r.action_type}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    const urgency = notDelivering && r.urgency === "now" ? "soon" : r.urgency;
    out.push({
      entityType,
      entityId,
      actionType: r.action_type,
      severity: mapActionSeverity(URGENCY_SEVERITY[urgency] || "info"),
      reasoning: r.why,
      proposedValue: {},
      signalData: {
        source: "on_demand_report",
        target_ref: r.target_ref || null,
        urgency: urgency || null,
        goal: r.goal || null,
        // Blot's specific card title (distinguishes two moves of the same action_type);
        // the card falls back to a generic per-action label when absent.
        title: r.title || null,
      },
    });
  }
  return out;
}
