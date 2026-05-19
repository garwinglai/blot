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

const SOFT_ROW_BUILDERS = {
  meta_connection: () => ({
    title: "Meta ad account not connected",
    detail: "Required to launch. The plan builds without it, but you can't push the campaign to Meta until your ad account is connected.",
    panel: "settings",
    icon_key: "meta_connection",
  }),
  pixel_id: (gap) => {
    // gap.reason for the LLM. The card needs a friendlier explanation that
    // tells the user WHY the pixel matters and WHEN it's optional. Without
    // it, the user sees "Pixel not committed" and has no idea whether that's
    // a launch blocker for their campaign.
    const isMultiplePixels = typeof gap.reason === "string" && gap.reason.startsWith("Ad account has");
    return {
      title: isMultiplePixels ? "Pick which pixel to use" : "Meta pixel not set",
      detail: isMultiplePixels
        ? "Your Meta account has multiple pixels. Required to launch any campaign optimizing for purchases or other conversions, so Meta knows which pixel's data to learn from."
        : "Required if you're optimizing for purchases, add-to-carts, or any conversion event. Meta needs the pixel to track what happens after the click and learn who buys. Traffic and awareness campaigns can skip it.",
      panel: "defaults",
      panelData: { section: "pixel" },
      icon_key: "pixel",
    };
  },
  no_audience: (gap) => {
    // Two flavors based on the user's SAVED DEFAULT (not the per-campaign
    // choice). audience_state is set by gapClassifier:
    //   - no_default: no audience default saved in campaign_defaults
    //   - cold_default: default is explicitly "cold_prospecting"
    const coldDefault = gap.audience_state === "cold_default";
    return {
      title: coldDefault
        ? "Default audience is set to cold prospecting"
        : "Set a default customer audience",
      detail: coldDefault
        ? "Your saved default for new campaigns is cold prospecting. Pick a real customer list as the default and every campaign auto-attaches it — skipping past buyers, finding lookalikes, and enabling retention ads."
        : "You haven't set a default audience for new campaigns. Save one in Defaults and every future campaign auto-attaches it — skipping past buyers, finding lookalikes, and enabling retention ads.",
      panel: "defaults",
      panelData: { section: "audience" },
      icon_key: "audience",
    };
  },
  brand_voice: () => ({
    title: "Brand voice missing",
    detail: "Describe how the brand sounds so creative copy doesn't read generic.",
    panel: "brandkit",
    icon_key: "brand",
  }),
  brand_target_audience: () => ({
    title: "Target audience description missing",
    detail: "Helps Blot frame creative against who the buyer actually is.",
    panel: "brandkit",
    icon_key: "brand",
  }),
  brand_words_to_avoid: () => ({
    title: "No banned-words list",
    detail: "Tell Blot which phrases are off-brand so creative copy stays on tone.",
    panel: "brandkit",
    icon_key: "brand",
  }),
};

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

/**
 * Build the SOFT rows from the gaps array.
 */
function buildSoftRows(softGaps) {
  const rows = [];
  for (const gap of softGaps || []) {
    const builder = SOFT_ROW_BUILDERS[gap.field];
    if (builder) {
      rows.push({ key: gap.field, ...builder(gap) });
    }
  }
  return rows;
}

/**
 * Top-level entry. Returns null when there are no SOFT rows to surface.
 * Signature accepts budgetRec / contextSnapshot / decisionContext for
 * compatibility with existing callers, but only `gaps` is consumed today
 * (the old INFO surface that read those args was retired).
 */
export function buildRecommendations({ gaps, budgetRec: _budgetRec, contextSnapshot: _contextSnapshot, decisionContext: _decisionContext }) {
  const soft = buildSoftRows(gaps?.soft);
  if (!soft.length) return null;
  return { soft };
}
