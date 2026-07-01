/**
 * Read a date selection from a request's search params into a service options
 * fragment for the Meta read services.
 *
 * Custom ranges arrive as `since`+`until` and become `{ timeRange: { since,
 * until } }`; otherwise a `datePreset` string becomes `{ datePreset }`. Returns
 * `{}` when neither is present so callers can apply their own default.
 *
 * The service layer (getCampaignInsights, getAdSetInsights, getAdInsights,
 * getInsightsWithBreakdowns) prefers `timeRange` over `datePreset` when both
 * are present, mapping it to Meta's `time_range`.
 */
export function readDateOptions(searchParams) {
  const since = searchParams.get("since");
  const until = searchParams.get("until");
  if (since && until) return { timeRange: { since, until } };

  const datePreset = searchParams.get("datePreset");
  return datePreset ? { datePreset } : {};
}
