/**
 * Sanity check: ADVANTAGE_PLUS_SHOPPING delivery type requires a catalog.
 *
 * The decision_context already tells the LLM whether catalog is available.
 * This check is the safety net for the rare case the LLM proposes ASC anyway
 * (LLM hallucination OR LLM wanted to surface the catalog upgrade card and
 * mistakenly chose ASC instead).
 *
 * On rejection: the LLM gets a structured message explaining the conflict
 * and either downgrades delivery_type to MANUAL_CBO_ADVANTAGE_AUDIENCE OR
 * uses the request_intake_card tool to ask the user to connect a catalog.
 */

export function checkCatalogForAsc(plan, ctx) {
  const errors = [];
  const catalogAvailable = !!ctx?.decision_context?.current_state?.catalog?.has_catalog
    && !!ctx?.decision_context?.current_state?.catalog?.catalog_id;

  if (!Array.isArray(plan?.campaigns)) return { passed: true, errors };

  plan.campaigns.forEach((campaign, ci) => {
    if (campaign.delivery_type !== "ADVANTAGE_PLUS_SHOPPING") return;
    if (!catalogAvailable) {
      errors.push({
        path: `campaigns[${ci}].delivery_type`,
        severity: "blocker",
        message: "Plan proposes ADVANTAGE_PLUS_SHOPPING but no Meta product catalog is synced. ASC requires a catalog assigned to the ad account.",
        suggested_value: "MANUAL_CBO_ADVANTAGE_AUDIENCE",
        suggested_value_reason: "Default modern Sales delivery without catalog requirement.",
        remediation_options: [
          {
            type: "downgrade_delivery_type",
            details: "Use MANUAL_CBO_ADVANTAGE_AUDIENCE — Sales campaign with Advantage+ Audience expansion at the ad set level.",
          },
          {
            type: "request_catalog_card",
            details: "Use the request_intake_card tool with card_type='catalog' to ask the user to connect their Shopify catalog. Re-propose ASC after they connect.",
          },
        ],
      });
    } else if (!campaign.catalog_id) {
      // Catalog available but plan didn't bind it. LLM error.
      errors.push({
        path: `campaigns[${ci}].catalog_id`,
        severity: "blocker",
        message: "ADVANTAGE_PLUS_SHOPPING requires catalog_id to be set on the campaign.",
        suggested_value: ctx.decision_context.current_state.catalog.catalog_id,
        suggested_value_reason: "Use the catalog_id from decision_context.current_state.catalog.",
      });
    }
  });

  return { passed: errors.length === 0, errors };
}
