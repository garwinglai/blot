/*
 * Maps the end-of-onboarding survey answers onto their first-class
 * user_profiles columns, so the answers survive independently of the
 * onboarding_state blob (which the client rewrites wholesale on every step)
 * and are easy to join against billing.
 *
 * Only answered questions are written. A later save carrying an empty survey
 * must never blank out an answer already recorded — these are write-once.
 * monthlyAdBudget has no column on purpose; it stays in the JSONB.
 */
export function surveyColumns(survey) {
  if (!survey || typeof survey !== "object") return {};
  const cols = {};
  if (survey.acquisitionSource) cols.acquisition_source = survey.acquisitionSource;
  if (survey.acquisitionSourceOther) cols.acquisition_source_other = survey.acquisitionSourceOther;
  if (survey.adsManagedBy) cols.ads_managed_by = survey.adsManagedBy;
  return cols;
}
