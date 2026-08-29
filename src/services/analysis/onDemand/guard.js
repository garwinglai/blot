/**
 * Analyzer — step 3: guard (the deterministic safety net). See BLOT-ANALYSIS-DESIGN.md.
 *
 * The LLM is trusted for judgment, not for safety. This filters its recommendations
 * down to ones that are valid and executable GIVEN the facts, and resolves each
 * target ref to a real Meta id. These are the moves that cost money if the model
 * gets them wrong, so they are code, not prose.
 */

import { MIN_IMPRESSIONS, MIN_CONVERSIONS_FOR_ECON } from "./gatherFacts";
import { mapActionSeverity } from "@/services/analysis/lifecycleUpsert";
import {
  RECOMMENDABLE_ACTION_KEYS as VALID_ACTIONS,
  ENTITY_REQUIRED_ACTION_KEYS as ENTITY_REQUIRED_ACTIONS,
  LIVE_ONLY_ACTION_KEYS as HARD_ACTIONS,
  SPEND_UP_ACTION_KEYS as SCALE_UP_ACTIONS,
  getLever,
} from "@/lib/ads/actions/registry";

// The action vocabulary + safety classifications all come from the registry (single source) —
// see ACTION_REGISTRY. The guard is the gate: action_type outside the recommendable set is
// dropped before it can hit the DB.
//   VALID_ACTIONS          = recommendable levers (emit gate)
//   ENTITY_REQUIRED_ACTIONS = must resolve a specific ad/ad-set target (kill_ad, kill_adset)
//   HARD_ACTIONS            = live spend/kill moves, incoherent on a non-delivering campaign
//   SCALE_UP_ACTIONS        = raise spend, blocked when profit is unconfirmed
const URGENCY_SEVERITY = { now: "warning", soon: "watch", monitor: "info" };

// A "proven dud" has burned this many acquisition-costs' worth of spend without
// reaching the conversion floor — killable even below the floor, because the spend
// itself is the proof it isn't working.
const DUD_SPEND_MULTIPLE = 3;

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

    // Creative-add levers (registry `params` include adset_id) land a NEW ad in an existing
    // AD SET. The model refs the fatiguing or winning AD, but the move targets that ad's PARENT
    // ad set — consolidation: the fresh creative joins the existing ad set so Meta rotates
    // between them. Resolve the card's entity to that landing ad set so the propose_creative flow
    // gets it directly. Drop the rec if no real ad set resolves — you can't add a creative to nothing.
    let needsAdSetChoice = false;
    if (getLever(r.action_type)?.params?.includes("adset_id") && entityType !== "adset") {
      let landing = entityType === "ad"
        ? adsets.find((as) => as.ref === targetEntity?.adset_ref)
        : null;
      if (!landing && adsets.length === 1) landing = adsets[0]; // single ad set → unambiguous
      if (landing?.id) {
        entityType = "adset";
        entityId = landing.id;
        targetEntity = landing;
      } else if (adsets.length > 1) {
        /**
         * ⚠️ THIS USED TO `continue`, AND IT DELETED GOOD ADVICE IN SILENCE. A
         * campaign-level `refresh_creative` (target_ref null) on a multi-ad-set campaign
         * resolved to no landing ad set and was dropped with no card, no log, no trace.
         * Observed live on 2026-08-29: Blot recommended "Add UGC-style challengers" on a
         * two-ad-set campaign and the owner would have seen nothing at all — indistinguish-
         * able, from outside, from Blot never having suggested creative.
         *
         * The recommendation was never the problem. Only ONE FACT was missing — which ad
         * set it lands in — and that is a question with an owner sitting right there. So it
         * survives at campaign level and carries a flag; the chat directive reads the flag
         * and settles the ad set in conversation before anything is built. Dropping a real
         * move to avoid asking a one-line question is the worse trade.
         */
        needsAdSetChoice = true;
      } else {
        // No ad sets at all — there is genuinely nothing to add a creative to.
        console.warn(`[guard] dropped ${r.action_type}: the campaign has no ad sets to land a creative in.`);
        continue;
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

    // Money safety: don't kill an entity that hasn't had a fair shot. Below the
    // economic-significance floor a CPA read is too thin to call it a loser, so a
    // single model call shouldn't cut it early and waste the invested spend —
    // UNLESS it's a proven dud that burned several acquisition-costs' worth without
    // getting there, which stays killable. This is the deterministic backstop for
    // the ~50-conversion best-practice the prompt teaches (kill-too-early is the
    // exact mistake we're meant to beat agencies on, so it can't be prompt-only).
    if (r.action_type === "kill_ad" || r.action_type === "kill_adset") {
      const conv = targetEntity?.conversions || 0;
      const beCpa = econ.breakeven_cpa_cents || null;
      const spent = targetEntity?.spend || 0;
      const provenDud = beCpa != null && spent >= beCpa * DUD_SPEND_MULTIPLE;
      if (conv < MIN_CONVERSIONS_FOR_ECON && !provenDud) continue;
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
      priorityRank: Number.isFinite(r.priority_rank) ? r.priority_rank : null,
      proposedValue: {},
      signalData: {
        source: "on_demand_report",
        target_ref: r.target_ref || null,
        urgency: urgency || null,
        goal: r.goal || null,
        // Blot's specific card title (distinguishes two moves of the same action_type);
        // the card falls back to a generic per-action label when absent.
        title: r.title || null,
        // Non-empty = this move is one step of a single decision (see group integrity below).
        group_id: (typeof r.group_id === "string" && r.group_id.trim()) || null,
        // The move is sound but did not name an ad set, and the campaign has more than one.
        // The chat directive asks the owner which, instead of the card being dropped.
        ...(needsAdSetChoice ? { needs_adset_choice: true } : {}),
      },
    });
  }
  return dropBrokenGroups(out, recs);
}

/**
 * Group integrity — a linked move survives whole or not at all.
 *
 * ⚠️ EVERY FILTER ABOVE DROPS ONE RECOMMENDATION AT A TIME, AND A GROUP IS NOT ONE
 * RECOMMENDATION. Consolidation reaches here as a pause plus a budget move; if the pause
 * fails the significance floor and the raise does not, the naive result is a lone "raise
 * the budget" card whose own `why` argues for pooling two ad sets that are both still
 * running. That is not a smaller version of the advice — it is the half that spends more
 * money without fixing anything, presented with the confidence of the whole.
 *
 * So the unit of survival is the group. This runs LAST, after every per-move gate, and
 * removes any group that did not come through intact. A group of one is also broken: the
 * model declared a dependency, and a dependency with nothing to depend on means the other
 * half was dropped for cause.
 *
 * Deliberately silent to the owner (a dropped group simply is not on the board) but noisy
 * in the log, because "Blot reasoned to consolidation and the owner never saw it" is
 * invisible from the outside and would otherwise look like the model never suggested it.
 */
function dropBrokenGroups(actions, recs) {
  const counts = new Map();
  for (const a of actions) {
    const g = a.signalData?.group_id;
    if (g) counts.set(g, (counts.get(g) || 0) + 1);
  }
  // What the model ASKED for, so we can tell "one member was filtered" from "the model
  // only ever emitted one" — both are dropped, but only the first is a real loss.
  const asked = new Map();
  for (const r of recs || []) {
    const g = typeof r.group_id === "string" ? r.group_id.trim() : "";
    if (g) asked.set(g, (asked.get(g) || 0) + 1);
  }
  const broken = new Set([...counts].filter(([g, n]) => n < 2 || n < asked.get(g)).map(([g]) => g));
  if (!broken.size) return actions;
  for (const g of broken) {
    console.warn(
      `[guard] dropped linked group "${g}": ${counts.get(g)} of ${asked.get(g) || 0} moves survived. ` +
      "Half a linked move is worse than none, so the whole group was withheld.",
    );
  }
  return actions.filter((a) => !broken.has(a.signalData?.group_id));
}
