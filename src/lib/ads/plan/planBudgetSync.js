/**
 * The single place that knows HOW a budget maps into plan_data — so a budget
 * change (Blot's own scale, or a reconcile of a change made directly in Meta)
 * lands in exactly the same spot every time and the plan can't drift into two
 * shapes. Pure mutators on a plan_data object.
 *
 * CBO: budget lives on the campaign entry (matched by meta_campaign_id), plus a
 * legacy top-level `budget_cents` for single-campaign plans.
 * ABO: budget lives on each ad set (matched by meta_adset_id), in the nested
 * campaigns[].ad_sets[] and the legacy flat ad_sets[].
 */

/** Mirror a new ad-set budget into plan_data. Returns true if a slot matched. */
export function syncAdSetBudget(planData, metaAdSetId, newBudgetCents) {
  let matched = false;
  for (const c of planData.campaigns || []) {
    for (const a of c.ad_sets || []) {
      if (a?.meta_adset_id === metaAdSetId) {
        a.budget_cents = newBudgetCents;
        matched = true;
      }
    }
  }
  for (const a of planData.ad_sets || []) {
    if (a?.meta_adset_id === metaAdSetId) {
      a.budget_cents = newBudgetCents;
      matched = true;
    }
  }
  return matched;
}

/** Mirror a new campaign (CBO) budget into plan_data. Returns true if it matched. */
export function syncCampaignBudget(planData, metaCampaignId, newBudgetCents) {
  let matched = false;
  const campaigns = planData.campaigns || [];
  for (const c of campaigns) {
    if (c?.meta_campaign_id === metaCampaignId) {
      c.budget_cents = newBudgetCents;
      matched = true;
    }
  }
  // Legacy top-level budget — only meaningful on a single-campaign plan.
  if (campaigns.length <= 1 && planData.budget_cents != null) {
    planData.budget_cents = newBudgetCents;
    matched = true;
  }
  return matched;
}

/** The campaign (CBO) budget currently recorded in plan_data, or null. */
export function planCampaignBudgetCents(planData, metaCampaignId) {
  const campaigns = planData?.campaigns || [];
  const match = campaigns.find((c) => c?.meta_campaign_id === metaCampaignId);
  if (match?.budget_cents != null) return match.budget_cents;
  if (campaigns.length <= 1 && planData?.budget_cents != null) return planData.budget_cents;
  return null;
}

/**
 * The ad-set (ABO) budget currently recorded in plan_data, or null.
 *
 * The mirror of syncAdSetBudget, and it has to read BOTH shapes for the same reason
 * the writer has to write both: older single-campaign plans keep their ad sets on a
 * flat top-level array.
 */
export function planAdSetBudgetCents(planData, metaAdSetId) {
  for (const c of planData?.campaigns || []) {
    for (const a of c.ad_sets || []) {
      if (a?.meta_adset_id === metaAdSetId && a.budget_cents != null) return a.budget_cents;
    }
  }
  for (const a of planData?.ad_sets || []) {
    if (a?.meta_adset_id === metaAdSetId && a.budget_cents != null) return a.budget_cents;
  }
  return null;
}
