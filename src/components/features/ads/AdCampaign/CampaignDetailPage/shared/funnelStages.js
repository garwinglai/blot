/**
 * Build the objective-aware acquisition funnel from a transformed insights row.
 *
 * Stages are returned top → bottom, each carrying the conversion rate off the
 * stage above it.
 *
 * ⚠️ REACH IS NOT A FUNNEL STAGE. impressions = reach × frequency, so the two
 * are the same event counted twice — a "rate" between them is 1/frequency and
 * renders a drop-off where nobody dropped. Reach and frequency are context
 * ("how many people, how often"), shown BESIDE the funnel by FlowBar.
 *
 * ⚠️ THE CLICK STAGE IS LINK CLICKS, NOT `clicks`. Meta's `clicks` counts
 * reactions, comments, expands and profile taps, so on a live ad set it read 13
 * against 8 real clicks to the site — inflating the top of the funnel and
 * deflating every rate below it. Meta publishes the link figure and its rate
 * (`inline_link_click_ctr`), so we read both rather than divide our own.
 *
 * Data only — no interpretation. The UI shows the flow; Blot explains it.
 */

import { objectiveFamily, resultForRow } from "@/lib/ads/metrics/adResults";
import { displayCtr } from "./utils";

// Re-exported so the surfaces that already import it from here keep working.
// The definition lives in lib/ads/metrics/adResults.js with the result tiers it
// belongs to — one classifier, not two that can drift apart.
export { objectiveFamily };

// First matching action_type by priority wins (exact match), so we never
// double-count Meta's overlapping omni_* / offsite_* variants.
function actionValue(actions, candidates) {
  if (!Array.isArray(actions)) return null;
  for (const type of candidates) {
    const hit = actions.find((a) => a.action_type === type);
    if (hit) return parseInt(hit.value || 0, 10);
  }
  return null;
}

/**
 * `rate` is Meta's own published figure where one exists, so the number matches
 * Ads Manager exactly. Only stages Meta publishes no rate for are divided here,
 * and those carry `computed: true` so the UI can say which is which.
 */
const STAGE = {
  impressions: { label: "Impressions", get: (i) => i.impressions ?? 0 },
  clicks: {
    label: "Link clicks",
    get: (i) => i.linkClicks ?? i.inlineLinkClicks ?? actionValue(i.actions, ["link_click"]),
    // Meta's published rate, or a measured 0 when it omitted it. See displayCtr.
    rate: (i) => displayCtr(i),
  },
  landing: { label: "Landing page views", get: (i) => actionValue(i.actions, ["landing_page_view"]) },
  content: { label: "Content views", get: (i) => actionValue(i.actions, ["view_content", "omni_view_content"]) },
  cart: { label: "Add to cart", get: (i) => actionValue(i.actions, ["add_to_cart", "omni_add_to_cart"]) },
  checkout: { label: "Checkout", get: (i) => actionValue(i.actions, ["initiate_checkout", "omni_initiated_checkout"]) },
  /**
   * The terminal stage — what the campaign was actually FOR. Always rendered,
   * even at zero: that zero IS the finding, and hiding it is what let a dead
   * campaign look untested.
   */
  result: { label: "Results", terminal: true },
};

const TEMPLATES = {
  sales: ["impressions", "clicks", "landing", "content", "cart", "checkout", "result"],
  leads: ["impressions", "clicks", "landing", "result"],
  traffic: ["impressions", "clicks", "landing", "result"],
  awareness: ["impressions", "clicks"],
  engagement: ["impressions", "clicks"],
  app: ["impressions", "clicks", "result"],
  default: ["impressions", "clicks", "landing", "result"],
};

/**
 * Reach and frequency — the people behind the impressions, not a funnel step.
 * Returned separately so a caller can render them as context.
 */
export function audienceContext(insights) {
  if (!insights) return null;
  const reach = insights.reach ?? null;
  const frequency = insights.frequency ?? null;
  if (!reach) return null;
  return { reach, frequency: frequency || null };
}

export function funnelStages(insights, objective) {
  if (!insights) return [];

  const template = TEMPLATES[objectiveFamily(objective)] || TEMPLATES.default;

  const stages = [];
  for (const key of template) {
    const stage = STAGE[key];
    if (stage.terminal) {
      const { count, label } = resultForRow(insights.actions, objective);
      stages.push({ key, label, value: count });
      continue;
    }
    const value = stage.get(insights);
    if (value == null) continue; // untracked action stage — skip, don't fake a 0
    stages.push({ key, label: stage.label, value, metaRate: stage.rate?.(insights) ?? null });
  }

  // Meta's published rate wins; anything it doesn't publish is divided off the
  // previous kept stage and flagged so the UI never implies Meta said it.
  return stages.map((s, idx) => {
    const prev = idx > 0 ? stages[idx - 1].value : null;
    if (s.metaRate != null) return { ...s, rate: s.metaRate, computed: false };
    const rate = prev && prev > 0 ? (s.value / prev) * 100 : null;
    return { ...s, rate, computed: rate != null };
  });
}
