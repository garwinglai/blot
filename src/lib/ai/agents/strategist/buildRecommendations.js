/**
 * Convert gap classifier output into the payload the
 * StrategistRecommendationsCard renders. Decouples the gap field naming
 * (internal) from the UI display titles + panel routes.
 *
 * Returns { soft: [...] } or null when soft is empty.
 *
 * SOFT rows include action routing (panel + panelData) so the card can
 * open the relevant settings/brand panel. There is no INFO surface — the
 * old "Good to know" section was retired. Profitability concerns surface
 * inside the budget-recommendation chat, not as a separate card row.
 * Audience capabilities + audience-not-ready states surface in chat
 * narrative (the customer_list flow / SAC context block).
 */

/**
 * Row builders for missing-input gaps surfaced by chat consult tools
 * (consult_budget_assessment, etc.) when the underlying compute degrades to a
 * lower precision tier. Each row points the user at the panel where they can
 * fill the gap; filling it sharpens future answers.
 *
 * Distinct from SOFT_ROW_BUILDERS (which serve the strategist's pre-launch
 * gap classifier) — kept separate so the surfaces evolve independently.
 */
const MISSING_INPUT_BUILDERS = {
  industry: () => ({
    title: "Industry not set",
    detail: "Set your industry so Blot can use real benchmarks for your vertical instead of generic averages. Sharpens budget and CPA targets across every future answer.",
    panel: "brandkit",
    panelData: { tab: "industry" },
    icon_key: "brand",
  }),
  product_type: () => ({
    title: "Product type missing",
    detail: "Physical, digital, service, or subscription — each has different conversion economics. Pick one to get a precise budget.",
    panel: "products",
    icon_key: "audience",
  }),
  product_price: () => ({
    title: "Product price missing",
    detail: "Without price, Blot can't compute break-even ROAS or how many sales you need to be profitable.",
    panel: "products",
    icon_key: "audience",
  }),
  product_aov: () => ({
    title: "Average order value not set",
    detail: "What customers actually spend per order — often higher than list price when you have upsells or multi-item baskets. Sharpens the budget number. Leave blank if there's no bundle behavior.",
    panel: "brandkit",
    panelData: { tab: "industry" },
    icon_key: "audience",
  }),
  product_margin: () => ({
    title: "Profit margin missing",
    detail: "Margin determines your break-even ROAS — the minimum return on ad spend that keeps you profitable.",
    panel: "products",
    icon_key: "audience",
  }),
};

/**
 * Build a recommendations card payload from a missing-inputs array returned
 * by a consult tool. Shape matches buildRecommendations() output so the same
 * StrategistRecommendationsCard renders both.
 */
export function buildMissingInputsRows(missingInputs) {
  if (!Array.isArray(missingInputs) || !missingInputs.length) return [];
  return missingInputs
    .map(({ key }) => {
      const builder = MISSING_INPUT_BUILDERS[key];
      if (!builder) return null;
      return { key, ...builder() };
    })
    .filter(Boolean);
}

