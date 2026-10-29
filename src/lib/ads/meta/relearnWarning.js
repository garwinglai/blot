/**
 * What a live change costs, in the owner's words, before they continue. Pure.
 *
 * Meta's own rules (help center, "Significant edits and learning phase" and "Last
 * significant edit", read 2026-10-29):
 *   - ANY change to an ad's creative, its targeting, its optimization event or its bid
 *     strategy is a significant edit. The WHOLE ad set re-enters learning, not just the ad.
 *     On a campaign budget, a bid change can send several ad sets back at once.
 *   - While learning, performance is less stable and cost per result is higher.
 *   - Judge cost only on results since the last significant edit, and expect about 50 before
 *     it is stable (META_LEARNING_EVENTS_PER_WEEK, the same floor the analyzer uses).
 *   - An edited published ad goes back through review, and the likes, comments and shares
 *     from before the edit may not be visible afterwards.
 *
 * ⚠️ SAY ONLY WHAT APPLIES TO THIS AD. The first version said all of it every time, so an ad
 * that had never delivered was warned about losing likes it did not have and restarting a
 * learning phase it never entered. What the ad has done decides the card:
 *   - `delivered: false` → nothing is lost. Only the review applies.
 *   - `engagement: 0`   → no likes or comments to lose, so that line goes.
 *   - unknown (null)    → the full list. Over-warning beats under-warning before a live change.
 *
 * ⚠️ STATED, NEVER BLOCKED (feedback_no_hard_blocks). The owner may want exactly this.
 * ⚠️ NO EM DASHES OR SEMICOLONS: this is UI copy (CLAUDE.md, Design Philosophy).
 */

import { META_LEARNING_EVENTS_PER_WEEK } from "@/lib/ads/business/resultFloors";

const WHAT = { ad: "This ad", adset: "This ad set", campaign: "This campaign" };

/**
 * @param {Object} p
 * @param {"ad"|"adset"|"campaign"} p.scope — what is being changed
 * @param {string|null} [p.adSetName]
 * @param {number|null} [p.adCount] — ads in that ad set
 * @param {number|null} [p.resultsPerWeek] — that ad set's results in the last 7 days; null = unknown
 * @param {boolean|null} [p.delivered] — has it ever been shown to anyone; null = unknown
 * @param {number|null} [p.engagement] — the ad's likes + comments + shares; null = unknown
 * @returns {{ lead: string|null, before: string[], learning: string|null, during: string[] }}
 */
export function relearnWarning({
  scope = "adset", adSetName = null, adCount = null, resultsPerWeek = null, delivered = null, engagement = null,
} = {}) {
  if (delivered === false) {
    return {
      lead: `${WHAT[scope] || "This"} has not run yet, so nothing is lost: no results, no likes and no learning to restart.`,
      before: scope === "ad" ? ["Meta reviews the change before the ad can run, usually within 24 hours."] : [],
      learning: null,
      during: [],
    };
  }

  const lead = scope === "ad" ? "This changes a live ad. It stays the same ad with its results so far, but:" : null;
  const before = scope === "ad"
    ? [
      "Meta reviews it again before the new version runs, usually within 24 hours.",
      ...(engagement === 0 ? [] : ["Its likes, comments and shares may disappear, so people seeing it lose that social proof."]),
    ]
    : [];

  const named = adSetName ? `the ad set "${adSetName}"` : "the ad set";
  let learning;
  if (scope === "campaign") {
    learning = "Every ad set in this campaign may restart learning.";
  } else if (scope === "ad") {
    learning = `This restarts learning for ${named}, so it affects ${adCount > 1 ? `all ${adCount} of its ads` : "every ad in it"}, not just this one.`;
  } else {
    learning = `This restarts learning for ${named}${adCount > 1 ? ` and all ${adCount} of its ads` : ""}.`;
  }

  const during = [
    "Cost per result usually goes up and is less stable from day to day.",
    settleLine(resultsPerWeek),
    scope === "ad"
      ? "Blot judges the new version only on its results from today on. The old version keeps the results it earned."
      // Only an ad's versions are split by date (meta_ad_versions). An ad set or campaign change
      // is not, so this says Meta's own guidance and promises nothing about Blot.
      : "Results from before today stop predicting what comes next.",
  ];
  return { lead, before, learning, during };
}

/** How long to settle, from this ad set's own pace when it is known. */
export function settleLine(resultsPerWeek) {
  const need = META_LEARNING_EVENTS_PER_WEEK;
  const base = `It takes about ${need} results to settle.`;
  if (resultsPerWeek == null || !Number.isFinite(resultsPerWeek)) return base;
  if (resultsPerWeek <= 0) return `${base} This ad set had no results in the last 7 days, so it may not settle at its current budget.`;
  const weeks = Math.ceil(need / resultsPerWeek);
  const pace = `${resultsPerWeek} result${resultsPerWeek === 1 ? "" : "s"} a week`;
  return `${base} At this ad set's pace of ${pace}, that is about ${weeks <= 1 ? "a week" : `${weeks} weeks`}.`;
}

/** Likes + comments + shares from an ad's lifetime Meta actions. Null when Meta gave none. */
export function engagementFrom(actions) {
  if (!Array.isArray(actions)) return null;
  const kinds = new Set(["post_reaction", "like", "comment", "post"]);
  return actions.filter((a) => kinds.has(a?.action_type)).reduce((n, a) => n + (parseInt(a.value, 10) || 0), 0);
}
