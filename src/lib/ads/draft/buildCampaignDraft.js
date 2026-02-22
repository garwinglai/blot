/**
 * Build CampaignDraft from DB campaign_draft + creative_experiment.
 * Phase D — assembles strategy + creative for final review.
 *
 * @param {Object} draftRow - campaign_drafts row
 * @param {Object} [experimentRow] - creative_experiments row (approved)
 * @returns {import("./types").CampaignDraft}
 */
export function buildCampaignDraft(draftRow, experimentRow = null) {
  const adSets = Array.isArray(draftRow.ad_sets) ? draftRow.ad_sets : [];
  const creativeBatch = experimentRow
    ? {
        hooks: experimentRow.hooks || [],
        headlines: experimentRow.headlines || [],
        primary_text: experimentRow.primary_text || [],
        ctas: experimentRow.ctas || [],
        angle_id: experimentRow.angle_id,
        persona_inferred: experimentRow.persona_inferred,
      }
    : null;

  return {
    id: draftRow.id,
    objective: draftRow.objective,
    campaign_name: draftRow.campaign_name,
    budget_total_cents: draftRow.budget_total_cents || 0,
    ad_sets: adSets.map((as) => ({
      id: as.id,
      name: as.name,
      budget_cents: as.budget_cents || 0,
      targeting: as.targeting,
      optimization_event: as.optimization_event || "OUTCOME_LEADS",
      ads: [],
    })),
    creative_batch: creativeBatch,
    strategy_plan: draftRow.guardrail_results?.results
      ? { results: draftRow.guardrail_results.results }
      : undefined,
  };
}
