/**
 * Build flat aggregated metrics object for diagnosis rules.
 * Computed once, passed to all 10 rules.
 */

export function buildDiagnosisMetrics(data, profileData) {
  const { coreMetrics, funnelData } = data;
  const campaignRows = coreMetrics.filter((r) => r.entity_type === "campaign");

  const totalSpendCents = campaignRows.reduce((s, r) => s + (r.spend_cents || 0), 0);
  const totalConversions = campaignRows.reduce((s, r) => s + (r.conversions || 0), 0);
  const totalImpressions = campaignRows.reduce((s, r) => s + (r.impressions || 0), 0);
  const totalClicks = campaignRows.reduce((s, r) => s + (r.clicks || 0), 0);

  // Frequency: average across campaign-level rows
  const freqRows = campaignRows.filter((r) => r.frequency > 0);
  const avgFrequency = freqRows.length > 0
    ? freqRows.reduce((s, r) => s + r.frequency, 0) / freqRows.length : 0;

  // CPM: average
  const cpmRows = campaignRows.filter((r) => r.cpm_cents > 0);
  const avgCPMCents = cpmRows.length > 0
    ? Math.round(cpmRows.reduce((s, r) => s + r.cpm_cents, 0) / cpmRows.length) : 0;

  // Effective status: most recent campaign-level row
  const latestCampaign = campaignRows[campaignRows.length - 1];
  const effectiveStatus = latestCampaign?.effective_status || null;

  // Days since first data point
  const firstDate = campaignRows[0]?.date;
  const daysSinceStart = firstDate
    ? Math.floor((Date.now() - new Date(firstDate).getTime()) / (1000 * 60 * 60 * 24)) : 0;

  // CTR trajectory: last 7 days vs prior 7 days
  const recent7 = campaignRows.slice(-7);
  const prior7 = campaignRows.slice(-14, -7);
  const latestCTR = avgField(recent7, "ctr");
  const priorCTR = avgField(prior7, "ctr");
  const ctrChangePct = priorCTR > 0 ? ((latestCTR - priorCTR) / priorCTR) * 100 : 0;

  // CPM trajectory
  const latestCPM = avgField(recent7, "cpm_cents");
  const priorCPM = avgField(prior7, "cpm_cents");
  const cpmChangePct = priorCPM > 0 ? ((latestCPM - priorCPM) / priorCPM) * 100 : 0;

  // Ad count
  const adIds = new Set(coreMetrics.filter((r) => r.entity_type === "ad").map((r) => r.entity_id));

  return {
    totalSpendCents,
    totalConversions,
    totalImpressions,
    totalClicks,
    avgFrequency,
    avgCPMCents,
    effectiveStatus,
    daysSinceStart,
    targetCPACents: profileData.breakEvenCPA || 0,
    latestCTR,
    priorCTR,
    ctrChangePct,
    cpmChangePct,
    adCount: adIds.size,
  };
}

function avgField(rows, field) {
  if (!rows.length) return 0;
  return rows.reduce((s, r) => s + (r[field] || 0), 0) / rows.length;
}
