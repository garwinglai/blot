/**
 * Build the objective-aware conversion funnel from a transformed insights row.
 *
 * Stages are returned top → bottom with each step's conversion rate off the
 * stage above it. Structural stages (impressions / reach / clicks) always
 * appear; action-based stages (landing view, add to cart, purchase…) drop out
 * when Meta returns nothing for them, so we never show a phantom zero row the
 * pixel never actually measured.
 *
 * Data only — no interpretation. The UI shows the flow; Blot explains it in chat.
 */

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

const STAGE = {
  impressions: { label: "Impressions", get: (i) => i.impressions ?? 0 },
  reach: { label: "Reach", get: (i) => i.reach ?? 0 },
  clicks: { label: "Clicks", get: (i) => i.clicks ?? 0 },
  landing: { label: "Landing views", get: (i) => actionValue(i.actions, ["landing_page_view"]) },
  cart: { label: "Add to cart", get: (i) => actionValue(i.actions, ["add_to_cart", "omni_add_to_cart"]) },
  checkout: { label: "Checkout", get: (i) => actionValue(i.actions, ["initiate_checkout", "omni_initiated_checkout"]) },
  purchase: {
    label: "Purchases",
    get: (i) => actionValue(i.actions, ["purchase", "omni_purchase"]) ?? i.conversions ?? null,
  },
  leads: {
    label: "Leads",
    get: (i) => actionValue(i.actions, ["lead", "complete_registration"]) ?? i.conversions ?? null,
  },
  results: { label: "Results", get: (i) => i.conversions ?? null },
};

const TEMPLATES = {
  sales: ["impressions", "clicks", "landing", "cart", "purchase"],
  leads: ["impressions", "clicks", "landing", "leads"],
  traffic: ["impressions", "clicks", "landing"],
  awareness: ["impressions", "reach", "clicks"],
  engagement: ["impressions", "clicks"],
  app: ["impressions", "clicks", "results"],
  default: ["impressions", "clicks", "results"],
};

// Meta's objective label, folded into one of seven families. Matches on
// substrings so both the current Ads Manager wording ("Sales", "Leads") and the
// legacy pre-ODAX spellings ("Conversions", "Lead Generation") land in the same
// bucket. Every surface that varies by objective classifies through this one
// function — the labels drift, the families don't.
export function objectiveFamily(objective) {
  const s = (objective || "").toLowerCase();
  if (/sale|conversion|purchase|ecommerce|catalog/.test(s)) return "sales";
  if (/lead/.test(s)) return "leads";
  if (/traffic|link|visit/.test(s)) return "traffic";
  if (/awareness|reach|brand/.test(s)) return "awareness";
  if (/engage/.test(s)) return "engagement";
  if (/app|install/.test(s)) return "app";
  return "default";
}

export function funnelStages(insights, objective) {
  if (!insights) return [];

  const template = TEMPLATES[objectiveFamily(objective)] || TEMPLATES.default;

  const stages = [];
  for (const key of template) {
    const value = STAGE[key].get(insights);
    if (value == null) continue; // untracked action stage — skip, don't fake a 0
    stages.push({ label: STAGE[key].label, value });
  }

  // Step conversion rate off the previous kept stage.
  return stages.map((s, idx) => {
    const prev = idx > 0 ? stages[idx - 1].value : null;
    return { ...s, rate: prev && prev > 0 ? (s.value / prev) * 100 : null };
  });
}
