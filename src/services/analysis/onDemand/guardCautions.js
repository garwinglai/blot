/**
 * The judgment checks the guard used to enforce by deleting a move, now said on the card instead.
 *
 * Owner's call 2026-10-29: Blot decides, the owner approves every card, and a rule that silently
 * removes Blot's advice makes it templated rather than reliant on the AI. So pausing on few
 * results, pausing while Meta is learning, raising spend with profit unconfirmed and moving money
 * on a campaign that is not running all reach the owner now, with the fact the old rule weighed
 * written plainly on the card. The model sees the same facts on its sheet and says in its why
 * why it is acting anyway.
 *
 * Each caution is data ({ kind, ...numbers }), not text, so the card formats money in the owner's
 * currency. MoveCautions.jsx has the words.
 */

import { MIN_IMPRESSIONS, MIN_CONVERSIONS_FOR_ECON } from "./gatherFacts";
import { LIVE_ONLY_ACTION_KEYS, SPEND_UP_ACTION_KEYS } from "@/lib/ads/actions/registry";

const KILLS = new Set(["kill_ad", "kill_adset"]);

/**
 * @param {string} actionType
 * @param {object|null} target - the resolved ad or ad set (null for a campaign-level move)
 * @param {object} facts - gatherFacts() output
 * @returns {object[]} cautions, in the order the owner should read them
 */
export function cautionsFor(actionType, target, facts = {}) {
  const out = [];
  const econ = facts.economics || {};
  if (LIVE_ONLY_ACTION_KEYS.has(actionType)) {
    if (facts.campaign_state === "ended" || facts.campaign_state === "dormant") out.push({ kind: "not_running" });
    else if (facts.status !== "ok") out.push({ kind: "little_delivery" });
  }
  if (SPEND_UP_ACTION_KEYS.has(actionType) && econ.revenue && econ.profitable == null) {
    out.push({ kind: "profit_unconfirmed" });
  }
  if (KILLS.has(actionType) && target) {
    const level = actionType === "kill_ad" ? "ad" : "adset";
    if (actionType === "kill_adset" && target.isLearning) out.push({ kind: "learning" });
    if ((target.impressions || 0) < MIN_IMPRESSIONS) out.push({ kind: "few_views", level, impressions: target.impressions || 0 });
    const results = target.conversions || 0;
    if (results < MIN_CONVERSIONS_FOR_ECON) {
      const odds = target.results_vs_reference || null;
      out.push({
        kind: "few_results",
        results,
        spend_cents: target.spend || 0,
        ...(odds ? { reference_cents: odds.reference_cents, basis: odds.basis, expected_results: odds.expected_results, chance_this_few_pct: odds.chance_this_few_pct } : {}),
      });
    }
  }
  return out;
}
