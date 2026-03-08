/**
 * Awareness direction playbook — deterministic.
 * Eugene Schwartz stages: unaware → problem_aware → solution_aware → product_aware → most_aware.
 * Cold start + broad: prefer unaware/problem_aware (introduce, stop scroll).
 * Warm/hot + leads/sales: prefer product_aware/most_aware.
 *
 * @see creativePlaybooks.js: AWARENESS_LEVELS, inferAwarenessFromObjective
 */

export const PLAYBOOK_META = {
  lastReviewed: "2026-01-15",
  nextReviewDue: "2026-04-15",
  sources: [
    { name: "Eugene Schwartz — Breakthrough Advertising", url: "https://en.wikipedia.org/wiki/Breakthrough_Advertising", accessed: "2026-01-15" },
  ],
  valuesToVerify: [],
};

import { AWARENESS_LEVELS } from "./creativePlaybooks";
import { inferAwarenessFromObjective } from "./creativePlaybooks";

const LEVEL_KEYS = Object.keys(AWARENESS_LEVELS);

/**
 * Recommend awareness level for creative direction.
 * Cold start + broad → unaware/problem (introduce, curiosity). Warm → solution/product. Hot → most.
 *
 * @param {Object} params
 * @param {boolean} [params.isColdStart]
 * @param {string} [params.objective] - Meta objective
 * @param {string} [params.tier]
 * @returns {{ level: string, label: string, reason: string }}
 */
export function recommendAwarenessLevel({ isColdStart, objective, tier }) {
  const inferred = inferAwarenessFromObjective(objective || "OUTCOME_LEADS");

  if (isColdStart) {
    // Cold start: broad audience, no pixel data — introduce problem/curiosity
    if (inferred === "unaware" || inferred === "problem_aware") {
      return {
        level: inferred,
        label: AWARENESS_LEVELS[inferred]?.label ?? inferred,
        reason: "Cold start — introduce the problem or curiosity to stop scroll",
      };
    }
    return {
      level: "problem_aware",
      label: AWARENESS_LEVELS.problem_aware?.label ?? "Problem Aware",
      reason: "Cold start — amplify pain and offer hope; works well for broad audiences",
    };
  }

  // Warm/hot: use objective-derived default
  return {
    level: inferred,
    label: AWARENESS_LEVELS[inferred]?.label ?? inferred,
    reason: `Fits ${objective === "OUTCOME_SALES" ? "sales" : "leads/traffic"} objective`,
  };
}

/** All awareness levels for UI (key, label). */
export function getAwarenessOptions() {
  return LEVEL_KEYS.map((key) => ({
    id: key,
    label: AWARENESS_LEVELS[key]?.label ?? key,
    sendValue: key,
  }));
}
