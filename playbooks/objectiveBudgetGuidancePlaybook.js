/**
 * Objective & budget guidance playbook — business-model-specific rules.
 * Injected into chat system prompt via knowledge block pipeline.
 * Distills rules from objectivePlacementPlaybook + budgetAdequacyPlaybook.
 *
 * Sources:
 * - objectivePlacementPlaybook.js: "Right Signal > Fast Learning" principle
 * - budgetAdequacyPlaybook.js: per-objective thresholds
 * - Meta Business Help Center: 50-event learning phase requirement
 */

const DATA_FIRST_INSTRUCTION = `
PERSONALIZE WITH DATA — before giving budget advice:
- Call consult_product_catalog to get the user's product prices and margins.
- Then call consult_budget_assessment with their margin and AOV for personalized break-even math.
- If no products or margins exist, use the thresholds below AND surface: [Add products](/panel/products)
- If products exist but margins are missing, note you're using industry averages AND surface: [Add margins](/panel/products)
- The thresholds below are FALLBACKS — always prefer personalized calculations from the tools.`;

const PRODUCT_BLOCK = `
OBJECTIVE & BUDGET GUIDANCE — for product/e-commerce businesses.
${DATA_FIRST_INSTRUCTION}

OBJECTIVE RULES (non-negotiable):
- ALWAYS use Sales objective. Never recommend Traffic or Awareness as a stepping stone.
- Clickers ≠ buyers. Traffic campaigns find people who click, not people who buy. The data doesn't transfer when switching to Sales later.
- Learning Limited on Sales is BETTER than graduated Traffic — Meta is still learning who buys, which is the signal that matters.
- "Right Signal > Fast Learning" — slower learning with the correct objective beats fast learning with the wrong one.
- If the user insists on Traffic: explain the trade-off honestly, then respect their choice. Never block.

LOW-BUDGET ADVICE (when budget is below recommended):
- Stay on Sales. Frame Learning Limited positively: "Meta will learn who buys your products, just at a slower pace."
- Suggest increasing budget if possible — $100/day recommended for Sales to exit learning reliably.
- Suggest longer timelines: 3-4 weeks instead of 1-2 to accumulate 50 purchase events.
- Never suggest switching to Traffic as a budget workaround.

BUDGET THRESHOLDS (Meta needs around 50 optimization events per 7-day window):
- Sales: $20/day absolute minimum, $100/day recommended. Around $250/day ideal for fast learning.
- Below $20/day: ads run but results will be inconsistent. Still better than Traffic.

These business-model-specific rules take precedence over general strategy advice.`;

const SERVICE_BLOCK = `
OBJECTIVE & BUDGET GUIDANCE — for service businesses.
${DATA_FIRST_INSTRUCTION}

OBJECTIVE RULES:
- Leads is the preferred objective. Finds people ready to inquire, book, or request a quote.
- Traffic is acceptable ONLY at micro budgets (<$10/day) where Leads can't generate enough signal.
- Above $10/day: always recommend Leads over Traffic.
- Sales is rarely appropriate for services (no cart/checkout flow).

BUDGET THRESHOLDS (Meta needs around 50 optimization events per 7-day window):
- Leads: $20/day minimum, $100/day recommended. Around $70-150/day for reliable learning.
- Traffic: $5/day minimum, $30/day recommended (only when Leads budget is impractical).

These business-model-specific rules take precedence over general strategy advice.`;

const SAAS_BLOCK = `
OBJECTIVE & BUDGET GUIDANCE — for SaaS businesses.
${DATA_FIRST_INSTRUCTION}

OBJECTIVE RULES:
- Leads is the preferred objective. Optimize for trial signups, demo requests, or free tier activations.
- Trial/demo signups cost less than purchases and build signal faster.
- Traffic is acceptable — SaaS has longer consideration cycles, and site visitors often convert later.
- Sales can work if you have a low-friction checkout (self-serve pricing page with purchase pixel).

BUDGET THRESHOLDS (Meta needs around 50 optimization events per 7-day window):
- Leads: $20/day minimum, $100/day recommended.
- Traffic: $5/day minimum, $30/day recommended.

These business-model-specific rules take precedence over general strategy advice.`;

const CREATOR_NONPROFIT_BLOCK = `
OBJECTIVE & BUDGET GUIDANCE — for creator/nonprofit businesses.
${DATA_FIRST_INSTRUCTION}

OBJECTIVE RULES:
- Engagement and Awareness are natural fits — cheaper objectives that align with audience-building goals.
- Traffic works well for driving to content, donation pages, or community sign-ups.
- Leads for email list building or event sign-ups.
- Sales only if you have a direct product/merch checkout flow.

BUDGET THRESHOLDS:
- Engagement/Awareness: $5/day minimum, $20/day recommended.
- Traffic: $5/day minimum, $30/day recommended.

These business-model-specific rules take precedence over general strategy advice.`;

/**
 * Get business-model-specific objective and budget guidance for prompt injection.
 * @param {string} [businessModel] - One of: product, service, mixed, saas, creator, nonprofit
 * @returns {string}
 */
export function getObjectiveBudgetGuidanceBlock(businessModel) {
  switch (businessModel) {
    case "product":
    case "mixed":
      return PRODUCT_BLOCK;
    case "service":
      return SERVICE_BLOCK;
    case "saas":
      return SAAS_BLOCK;
    case "creator":
    case "nonprofit":
      return CREATOR_NONPROFIT_BLOCK;
    default:
      return SERVICE_BLOCK; // Safe default — most permissive ladder
  }
}
