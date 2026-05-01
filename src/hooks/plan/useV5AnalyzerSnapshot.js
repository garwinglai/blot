"use client";

import useSWR from "swr";

const fetcher = (url) =>
  fetch(url).then((r) => {
    if (!r.ok) throw new Error(`Snapshot fetch failed (${r.status})`);
    return r.json();
  });

/**
 * useV5AnalyzerSnapshot(metaCampaignId)
 *
 * Reads the most recent persisted findings + recommendations from
 * GET /api/campaigns/[id]/analyzer. SWR-driven so the dashboard renders
 * stored analyzer state on mount without re-firing the analyzer.
 *
 * Reshapes diagnosis_results rows into the same branchResult shape the
 * runV5Analyzer pipeline produces so FindingsQueue / FindingCard can
 * render either source identically.
 *
 * For pre-push plans (no metaCampaignId) returns null without fetching.
 */
export function useV5AnalyzerSnapshot(metaCampaignId) {
  const { data, error, isLoading, mutate } = useSWR(
    metaCampaignId ? `/api/campaigns/${metaCampaignId}/analyzer` : null,
    fetcher,
    { revalidateOnFocus: false, dedupingInterval: 30_000 },
  );

  const findings = (data?.findings || []).map(reshapeFinding);
  const perAdFindings = findings.filter((f) => f.signal_data?.per_ad);
  const conflicts = findings.filter((f) => f.branch_id === "conflict");
  const branchFindings = findings.filter((f) => !f.signal_data?.per_ad && f.branch_id !== "conflict");

  return {
    findings: branchFindings,
    perAdFindings,
    conflicts,
    recommendations: data?.recommendations || [],
    campaignFunnelStates: data?.campaign_funnel_states || [],
    fetchedAt: data?.fetched_at || null,
    isLoading,
    error,
    refresh: mutate,
  };
}

function reshapeFinding(row) {
  const sd = row.signal_data || {};
  return {
    branch_id: sd.branch_id || row.rule_key,
    stable_id: row.rule_key,
    fired_at: row.created_at,
    trigger_rule: null,
    affected_stage: sd.affected_stage || null,
    severity: severityToV5(row.severity),
    confidence: sd.rule_confidence_at_fire || "moderate",
    rule_confidence_at_fire: sd.rule_confidence_at_fire || "moderate",
    finding: {
      title: row.title,
      summary: row.description,
      observed_pct: sd.observed_pct,
      expected_band: sd.expected_band,
      contributing_ads: sd.contributing_ads || [],
      source: sd.source,
    },
    recommendations: [], // recommendations live on lifecycle_actions; FindingCard tolerates empty
    next_evaluation_in_hours: sd.next_evaluation_in_hours,
    resolution_state: row.status,
    signal_data: sd,
  };
}

function severityToV5(s) {
  if (s === "warning") return "warn";
  return s || "info";
}
