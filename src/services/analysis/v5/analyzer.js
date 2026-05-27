/**
 * v5 Phase F — Top-level analyzer (pure function).
 *
 * Master §11: "Pure function. Side effects (notifications, DB writes) happen
 * in caller." The analyzer assembles the AnalyzerResult; evaluateCheckpoints.js
 * imports it, persists outputs, triggers checkpoint recompute, fires
 * notifications.
 *
 * Master §11 AnalyzerResult shape:
 *   { campaign_id, plan_version, analyzed_at, data_window,
 *     campaign_funnel_states, ad_set_funnel_states, ad_funnel_states,
 *     health_state, findings, per_ad_findings, cluster_findings,
 *     observability }
 *
 * Branch ordering (master §10):
 *   1-3 sequential   : input_drift > observability_failure > delivery_failure
 *   4-8 parallel     : hook|click|lp|atc|checkout (no upstream-suppresses-downstream)
 *   9-10 last        : scale_signal, kill_signal
 *   11               : conflict (findConflicts after 4-10)
 *
 * Tracer-bullet (master §22): hook_failure shipped end-to-end first; other
 * branches land as breadth on this same skeleton.
 *
 * Source: BLOT-V5-ARCHITECTURE.md §10, §11, §22 | confidence: HIGH.
 */

import { isV5Plan } from "@/hooks/plan/planViewModel";
import { computeFunnelStates } from "./computeFunnelStates";
import { dispatchUnmeasured } from "./dispatchUnmeasured";
import { stagesForCreativeMix, legacyStageBandsFromExpectedBands } from "@/lib/ads/plan/v5/funnelTaxonomy.constants";
import { SEQUENTIAL_BRANCHES, PARALLEL_BRANCHES, LATE_BRANCHES } from "./branches";
import { findConflicts } from "./findConflicts";
import { applyLikelyConsequence } from "./applyLikelyConsequence";
import { evaluatePerAdFindings } from "./perAdFindings";

function applySuppressionGate(findings, recentActions) {
  const suppressedStages = new Set();
  const suppressedAll = (recentActions || []).some((a) => {
    const list = a?.signal_data?.suppress_findings_on || [];
    if (list.includes("all")) return true;
    list.forEach((s) => suppressedStages.add(s));
    return false;
  });
  if (suppressedAll) return [];
  return findings.filter((f) => !suppressedStages.has(f.affected_stage));
}

/**
 * @param {object} args
 * @param {object} args.plan          - campaign_plans row (with plan_data)
 * @param {object} args.observed      - { window, aggregates, rates, delivery, perAd[], breakdowns }
 * @param {object} args.playbooksAtVersion
 * @param {object} args.diagnosticServices
 * @param {Array}  args.previousOutcomes
 * @param {Array}  args.recentActions
 * @param {object|null} args.pixelHealth
 * @returns {object} AnalyzerResult per master §11
 */
export function runV5Analyzer({
  plan,
  observed = {},
  playbooksAtVersion = {},
  diagnosticServices = {},
  previousOutcomes = [],
  recentActions = [],
  pixelHealth = null,
} = {}) {
  if (!plan?.plan_data || !isV5Plan(plan.plan_data)) {
    return { skipped: true, reason: "v4_plan", campaign_id: plan?.campaign_id ?? null };
  }

  const analyzedAt = new Date().toISOString();
  const planVersion = plan.version || plan.plan_data?.version || 1;

  // Path C: plan writes `expected_bands` (unified shape, 15 entries kind-tagged).
  // computeFunnelStates expects legacy stage-band shape; convert at boundary.
  // Branches that need non-stage bands (deliveryFailure, hookFailure,
  // checkoutFriction) read them directly from `expected_bands` by metric key.
  const expectedBands = plan.plan_data?.hypothesis?.expected_bands || [];
  const bands = legacyStageBandsFromExpectedBands(expectedBands);
  const creativeMix = plan.plan_data?.test_structure?.creative_mix || "mixed";
  const stages = stagesForCreativeMix(creativeMix);

  const measuredMap = dispatchUnmeasured({
    stages,
    pixelHealth,
    shopifyConnected: !!plan.plan_data?._shopifyConnected,
  });

  const funnelStateBundle = computeFunnelStates({
    bands,
    observedCampaign: observed.rates || {},
    adSetSlices: observed.adSetSlices || [],
    adSlices: observed.adSlices || [],
    measuredMap,
  });

  const services = diagnosticServices || {};
  const profileData = playbooksAtVersion?.profileData || null;

  // ── Branches 1-3: sequential. branch 1 (input_drift) wins; branches 2-3
  // still run (master §10: "evaluated sequentially first"). The orchestrator
  // does NOT short-circuit on first fire — we surface all three so the UI
  // can show full observability even when input has drifted.
  const sequentialFindings = SEQUENTIAL_BRANCHES
    .map((branch) => branch.evaluate({
      plan, observed, pixelHealth,
      currentInputs: observed.currentInputs || null,
    }))
    .filter(Boolean);

  // ── Branches 4-8: parallel funnel-stage (master §10: "no upstream-suppresses-downstream") ──
  const parallelFindings = PARALLEL_BRANCHES
    .map((branch) => branch.evaluate({ plan, observed, funnelStates: funnelStateBundle.campaign_funnel_states, services }))
    .filter(Boolean);

  // ── Branches 9-10: scale_signal / kill_signal ──
  const lateFindings = LATE_BRANCHES
    .map((branch) => branch.evaluate({ plan, observed, profileData }))
    .filter(Boolean);

  let findings = [...sequentialFindings, ...parallelFindings, ...lateFindings];
  findings = applySuppressionGate(findings, recentActions);
  findings = applyLikelyConsequence({ findings, funnelStates: funnelStateBundle.campaign_funnel_states });

  // ── Branch 11: conflict (after 4-10 evaluate) ──
  const conflicts = findConflicts({ findings, recentActions });

  return {
    campaign_id: plan.campaign_id,
    plan_id: plan.id,
    plan_version: planVersion,
    analyzed_at: analyzedAt,
    data_window: observed.window || null,
    campaign_funnel_states: funnelStateBundle.campaign_funnel_states,
    ad_set_funnel_states: funnelStateBundle.ad_set_funnel_states,
    ad_funnel_states: funnelStateBundle.ad_funnel_states,
    health_state: {
      overall: deriveOverall(findings, funnelStateBundle.campaign_funnel_states),
      funnel_states: funnelStateBundle.campaign_funnel_states,
    },
    findings,
    per_ad_findings: evaluatePerAdFindings({ plan, observed }),
    cluster_findings: [], // LLM site #8 ships in breadth pass
    conflict_findings: conflicts,
    observability: {
      pixel_health: pixelHealth,
      stages_unmeasured: stages.filter((s) => measuredMap[s]?.state === "unmeasured"),
      data_sufficiency: bands.length > 0 ? "ok" : "no_bands",
    },
  };
}

function deriveOverall(findings, states) {
  // Source: master §11 health_state — impression stage has no band by design
  // (entry point); exclude from overall classification | confidence: HIGH
  const measurable = states.filter((s) => s.stage !== "impression");
  if (measurable.some((s) => s.severity === "critical")) return "red";
  if (findings.length > 0) return "amber";
  if (measurable.length > 0 && measurable.every((s) => s.state === "insufficient_signal")) return "insufficient_signal";
  return "green";
}
