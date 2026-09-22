/**
 * Meta's incremental attribution — the other way of deciding which sales an ad gets credit
 * for, and whether this ad set is allowed to use it.
 *
 * ⚠️ IT IS NOT A SHORTER WINDOW, IT IS A DIFFERENT QUESTION. Standard attribution asks "did
 * this person see or click the ad before buying, inside N days" and credits the last ad that
 * did. Incremental holds back a group who never see the ad at all and credits only the
 * difference between them and the people who did — so it answers "would this sale have
 * happened anyway", which is the question an owner is actually asking when they wonder
 * whether the ads are working. It reports FEWER conversions than the standard window, always,
 * and that is the point rather than a fault.
 *
 * ⚠️ THE DEPENDENCIES ARE META'S AND THE FIELD MUST STATE THE ONE THAT IS UNMET. Meta greys
 * the option out in Ads Manager without saying why, and an owner who has heard of the
 * feature then hunts for it. Each rule here returns the sentence that names the exact field
 * standing in the way, on the same page as the field.
 *
 * ⚠️ WHAT IT CANNOT CHECK, IT SAYS RATHER THAN ASSUMES. Incremental attribution only ever
 * sees conversions that reach Meta, so a pixel with gaps or a half-finished Conversions API
 * produces a confident number built on missing data. Blot cannot read the pixel's payloads
 * from here, so eligibility never claims the signal is good — the caveat travels with the
 * option instead.
 *
 * Pure — no IO, no React.
 */

const CONVERSION_OBJECTIVES = new Set(["OUTCOME_SALES", "OUTCOME_LEADS"]);

/**
 * Can this ad set run incremental attribution, and if not, which field is in the way?
 *
 * @param {{metaObjective?: string, conversionLocation?: string, performanceGoal?: string}} ctx
 * @returns {{eligible: boolean, reason: string|null}}
 */
export function incrementalAttributionEligibility({
  metaObjective, conversionLocation, performanceGoal,
} = {}) {
  if (!CONVERSION_OBJECTIVES.has(metaObjective)) {
    return {
      eligible: false,
      reason: "Meta only offers this on Sales and Leads campaigns, because it needs a conversion to measure. Change the objective on the campaign.",
    };
  }
  if (conversionLocation === "INSTANT_FORM") {
    return {
      eligible: false,
      reason: "Meta needs the conversion to happen on your website, where a holdout group can be measured. This ad set collects leads in a form inside Facebook.",
    };
  }
  // Blot only ever writes CONVERSIONS or VALUE, and both qualify — so this fires on a plan
  // carrying a goal from somewhere else, or an imported ad set optimising for clicks.
  if (performanceGoal && performanceGoal !== "CONVERSIONS" && performanceGoal !== "VALUE") {
    return {
      eligible: false,
      reason: "Meta needs the performance goal to be maximizing the number or the value of conversions. This ad set optimises for something else.",
    };
  }
  return { eligible: true, reason: null };
}

/** What the row shows when it is not being edited. */
export function attributionModelLabel(adSet) {
  return adSet?.incremental_attribution ? "Incremental attribution" : "Standard";
}
