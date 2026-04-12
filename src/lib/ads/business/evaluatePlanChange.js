/**
 * evaluatePlanChange — deterministic verdict engine for plan edits proposed via chat.
 *
 * Pure function. Given the current plan, brand kit, and a list of proposed changes,
 * runs the proposed values through the same playbooks that produced the original plan
 * and returns a structured verdict the AI can quote (never invent) and the
 * PlanEditApprovalCard can render.
 *
 * The AI never decides whether a change is good or bad — it calls this function and
 * reports the result. Source-grounded advice, zero hallucination.
 *
 * Sources used: budgetPacingPlaybook, learningPhaseViability, objectivePlacementPlaybook,
 * industryBenchmarks, runGuardrails, BUDGET_TIERS.
 */

import { computePhasedPlan } from "@/playbooks/budgetPacingPlaybook";
import { learningPhaseViabilityCheck } from "@/lib/ads/business/learningPhaseViability";
import { buildGoalRecommendation } from "@/playbooks/objectivePlacementPlaybook";
import { runGuardrails } from "@/lib/ads/guardrails";
import { getBudgetTier } from "@/lib/ads/business/tiers";
import { inferBusinessModel } from "@/playbooks/businessModelMap";

const FIELD_LABELS = {
  budget_cents: "budget",
  budget_period: "budget period",
  "schedule.duration_days": "duration",
  objective: "campaign objective",
  "audience.type": "audience type",
  "audience.description": "audience description",
  "creative_direction.angles": "creative angles",
  "success_metrics.target_roas": "target ROAS",
  "success_metrics.target_cpa_cents": "target CPA",
  margin_percent: "profit margin",
};

const VERDICT_RANK = { good: 0, neutral: 1, risky: 2, bad: 3 };

/**
 * @param {Object} args
 * @param {Object} args.plan - plan_data object
 * @param {Object} args.brandKit - { industry, margin_percent, aov_cents, business_name, business_type }
 * @param {Array<{field: string, newValue: any}>} args.proposedChanges
 * @returns {{
 *   verdict: "good"|"neutral"|"risky"|"bad",
 *   reasoning: string,
 *   recommendation: { changes: Array<{field, value, isBlotSubstitution: boolean}>, reasoning: string } | null,
 *   sourcesUsed: string[],
 *   needsWebSearch: boolean,
 *   webSearchQuery: string | null,
 *   guardrailViolation: { field: string, message: string } | null,
 *   perFieldReasons: Array<{ field: string, label: string, verdict: string, reasoning: string }>,
 * }}
 */
export function evaluatePlanChange({ plan, brandKit, proposedChanges }) {
  const sources = new Set();
  const perFieldVerdicts = [];
  const recommendedSubstitutions = [];
  let needsWebSearch = false;
  let webSearchQuery = null;

  // Build a hypothetical plan with all proposed changes applied at once
  const hypothetical = applyChanges(deepClone(plan), proposedChanges);
  const safeBrandKit = brandKit || {};

  // Hard guardrail check first (Meta minimums, supported objectives, etc.)
  const guardrailViolation = checkGuardrails(hypothetical);

  // Per-field evaluation
  for (const change of proposedChanges) {
    const result = evaluateField(change.field, change.newValue, plan, hypothetical, safeBrandKit);
    perFieldVerdicts.push(result);
    result.sources.forEach((s) => sources.add(s));
    if (result.recommendedValue != null) {
      recommendedSubstitutions.push({
        field: change.field,
        value: result.recommendedValue,
        reasoning: result.recommendedReasoning || result.reasoning,
      });
    }
    if (result.needsWebSearch) {
      needsWebSearch = true;
      webSearchQuery = webSearchQuery || result.webSearchQuery;
    }
  }

  // Aggregate worst per-field verdict
  let aggregateVerdict = "good";
  for (const v of perFieldVerdicts) {
    if (VERDICT_RANK[v.verdict] > VERDICT_RANK[aggregateVerdict]) {
      aggregateVerdict = v.verdict;
    }
  }
  if (guardrailViolation) aggregateVerdict = "bad";

  // Build aggregate prose
  const reasoning = perFieldVerdicts
    .map((v) => v.reasoning)
    .filter(Boolean)
    .join(" ");

  // Build recommendation object — substitutes ONLY the disagreed fields,
  // preserves user's choices on every other field
  let recommendation = null;
  if (recommendedSubstitutions.length > 0) {
    const recChanges = proposedChanges.map((c) => {
      const sub = recommendedSubstitutions.find((s) => s.field === c.field);
      return sub
        ? { field: c.field, value: sub.value, isBlotSubstitution: true }
        : { field: c.field, value: c.newValue, isBlotSubstitution: false };
    });
    recommendation = {
      changes: recChanges,
      reasoning: recommendedSubstitutions.map((s) => s.reasoning).join(" "),
    };
  }

  return {
    verdict: aggregateVerdict,
    reasoning,
    recommendation,
    sourcesUsed: Array.from(sources),
    needsWebSearch,
    webSearchQuery,
    guardrailViolation,
    perFieldReasons: perFieldVerdicts.map((v) => ({
      field: v.field,
      label: FIELD_LABELS[v.field] || v.field,
      verdict: v.verdict,
      reasoning: v.reasoning,
    })),
  };
}

// ───────────────────────────────────────────────────────────────────────────
// Per-field handlers
// ───────────────────────────────────────────────────────────────────────────

function evaluateField(field, newValue, plan, hypothetical, brandKit) {
  switch (field) {
    case "budget_cents":
    case "budget_period":
    case "schedule.duration_days":
      return { field, ...handleBudgetOrDuration(field, newValue, hypothetical, brandKit) };
    case "objective":
      return { field, ...handleObjective(newValue, hypothetical, brandKit) };
    case "audience.type":
    case "audience.description":
      return { field, ...handleAudience(field, newValue) };
    case "creative_direction.angles":
      return { field, ...handleCreativeAngles() };
    case "success_metrics.target_roas":
    case "success_metrics.target_cpa_cents":
      return { field, ...handleTargetMetric(field, newValue, hypothetical, brandKit) };
    case "margin_percent":
      return { field, ...handleMargin(newValue) };
    default:
      return {
        field,
        verdict: "neutral",
        reasoning: `Updating ${FIELD_LABELS[field] || field}.`,
        sources: [],
        recommendedValue: null,
        recommendedReasoning: null,
        needsWebSearch: false,
        webSearchQuery: null,
      };
  }
}

function handleBudgetOrDuration(field, newValue, hypothetical, brandKit) {
  const dailyBudgetCents = hypothetical.budget_cents;
  const durationDays = hypothetical.schedule?.duration_days || 14;
  const totalBudgetCents = dailyBudgetCents * durationDays;
  const metaObjective = normalizeObjective(hypothetical.objective);
  const industry = brandKit.industry || null;
  const margin = brandKit.profit_margin_percent ?? brandKit.margin_percent ?? hypothetical.margin_percent ?? null;
  // AOV comes from the plan's persisted aov_cents (selected product price), never from
  // Shopify aggregates. Falls back to null if the plan was created before Phase 1.
  const aov = hypothetical.aov_cents ?? null;
  const dollars = (c) => `$${Math.round(c / 100)}`;

  const phased = computePhasedPlan({
    totalBudgetCents,
    objectiveKey: metaObjective,
    marginPercent: margin,
    priceCents: aov,
    industryCategory: industry,
  });

  const viability = learningPhaseViabilityCheck({
    dailyBudgetCents,
    targetCpaCents: hypothetical.success_metrics?.target_cpa_cents || null,
    adSetCount: hypothetical.ad_sets?.length || 1,
    metaObjective,
    industryCategory: industry,
    brandKit: { industry, business_type: brandKit.business_type },
  });

  const sources = [
    "budgetPacingPlaybook",
    industry ? `industryBenchmarks#${industry}` : "industryBenchmarks",
    "learningPhaseViability",
  ];

  // Worst case: budget can't even cover Phase 1 learning
  if (phased.scenario === "cant_cover_phase1") {
    const recDaily = phased.blotRecommendedPhase1Daily;
    return {
      verdict: "risky",
      reasoning:
        `At ${dollars(dailyBudgetCents)}/day over ${durationDays} days, the campaign won't gather enough data for Meta to exit the learning phase. ` +
        `Meta needs about 50 conversions in 7 days to learn what's working. ` +
        `For your industry, that takes around ${dollars(recDaily)}/day.`,
      sources,
      recommendedValue: field === "budget_cents" ? recDaily : null,
      recommendedReasoning:
        field === "budget_cents"
          ? `${dollars(recDaily)}/day is the minimum to clear Meta's learning phase given your industry benchmarks.`
          : null,
      needsWebSearch: false,
      webSearchQuery: null,
    };
  }

  // Viability flagged learning-limited risk
  if (viability.learningPhaseRisk === "high") {
    return {
      verdict: "risky",
      reasoning: viability.warning || `${dollars(dailyBudgetCents)}/day may not exit Meta's learning phase.`,
      sources,
      recommendedValue:
        field === "budget_cents" && viability.recommendedBudgetCents ? viability.recommendedBudgetCents : null,
      recommendedReasoning:
        field === "budget_cents" && viability.recommendedBudgetCents
          ? `${dollars(viability.recommendedBudgetCents)}/day projects roughly 50 conversions per week, enough for Meta to exit learning.`
          : null,
      needsWebSearch: false,
      webSearchQuery: null,
    };
  }

  // Healthy
  const projection = viability.projectedWeeklyConversions;
  return {
    verdict: "good",
    reasoning:
      `${dollars(dailyBudgetCents)}/day over ${durationDays} days projects roughly ${projection ?? "enough"} conversions per week, ` +
      `which is healthy for Meta's learning phase.`,
    sources,
    recommendedValue: null,
    recommendedReasoning: null,
    needsWebSearch: false,
    webSearchQuery: null,
  };
}

function handleObjective(newValue, hypothetical, brandKit) {
  const newGoalKey = (newValue || "").toString().toLowerCase().replace(/^outcome_/, "");
  const dailyBudgetCents = hypothetical.budget_cents;
  const margin = brandKit.profit_margin_percent ?? brandKit.margin_percent ?? hypothetical.margin_percent ?? null;
  // AOV from the plan, not Shopify aggregates (see handleBudgetOrDuration for rationale).
  const aov = hypothetical.aov_cents ?? null;

  const recommendation = buildGoalRecommendation({
    userGoal: newGoalKey,
    dailyCents: dailyBudgetCents,
    aovCents: aov,
    marginPct: margin,
    businessModel: inferBusinessModel(brandKit),
  });

  const sources = ["objectivePlacementPlaybook"];

  if (!recommendation?.aligned && recommendation?.recommended_objective) {
    const recLabel = recommendation.recommended_label || recommendation.recommended_objective;
    return {
      verdict: "risky",
      reasoning: `${recommendation.conclusion || ""} ${(recommendation.reasons || []).join(". ")}`.trim(),
      sources,
      recommendedValue: recommendation.recommended_objective.replace("OUTCOME_", ""),
      recommendedReasoning: `${recLabel} fits your business model and budget better. ${recommendation.conclusion || ""}`,
      needsWebSearch: false,
      webSearchQuery: null,
    };
  }

  return {
    verdict: "good",
    reasoning: recommendation?.conclusion || `${newValue} aligns with your business model and budget.`,
    sources,
    recommendedValue: null,
    recommendedReasoning: null,
    needsWebSearch: false,
    webSearchQuery: null,
  };
}

function handleAudience(field, newValue) {
  return {
    verdict: "neutral",
    reasoning:
      `Updating ${FIELD_LABELS[field]} to "${newValue}". ` +
      `Heads up: Meta's broad targeting (Advantage+) often outperforms hand-picked interests, ` +
      `so make sure this narrowing is intentional.`,
    sources: ["objectivePlacementPlaybook"],
    recommendedValue: null,
    recommendedReasoning: null,
    needsWebSearch: false,
    webSearchQuery: null,
  };
}

function handleCreativeAngles() {
  return {
    verdict: "neutral",
    reasoning:
      `Updating creative angles. Meta's Andromeda system uses creative diversity to match ads to audience segments, ` +
      `so a varied set of angles is healthy.`,
    sources: ["creativePlaybooks"],
    recommendedValue: null,
    recommendedReasoning: null,
    needsWebSearch: false,
    webSearchQuery: null,
  };
}

function handleTargetMetric(field, newValue, hypothetical, brandKit) {
  const dailyBudgetCents = hypothetical.budget_cents;
  const metaObjective = normalizeObjective(hypothetical.objective);
  const industry = brandKit.industry || null;
  const targetCpaCents =
    field === "success_metrics.target_cpa_cents" ? newValue : hypothetical.success_metrics?.target_cpa_cents;

  const viability = learningPhaseViabilityCheck({
    dailyBudgetCents,
    targetCpaCents,
    adSetCount: hypothetical.ad_sets?.length || 1,
    metaObjective,
    industryCategory: industry,
    brandKit: { industry, business_type: brandKit.business_type },
  });

  if (viability.learningPhaseRisk === "high") {
    return {
      verdict: "risky",
      reasoning: viability.warning || `Updating ${FIELD_LABELS[field]} to ${newValue} may push the campaign into Learning Limited.`,
      sources: ["learningPhaseViability"],
      recommendedValue: null,
      recommendedReasoning: null,
      needsWebSearch: false,
      webSearchQuery: null,
    };
  }

  return {
    verdict: "neutral",
    reasoning: `Updated ${FIELD_LABELS[field]} target. The plan's learning phase projection still looks healthy.`,
    sources: ["learningPhaseViability"],
    recommendedValue: null,
    recommendedReasoning: null,
    needsWebSearch: false,
    webSearchQuery: null,
  };
}

function handleMargin(newValue) {
  return {
    verdict: "neutral",
    reasoning:
      `Updating profit margin to ${newValue}%. ` +
      `This changes break-even ROAS and CPA targets — those numbers will be regenerated when you apply the change.`,
    sources: ["mathHelpers"],
    recommendedValue: null,
    recommendedReasoning: null,
    needsWebSearch: false,
    webSearchQuery: null,
  };
}

// ───────────────────────────────────────────────────────────────────────────
// Helpers
// ───────────────────────────────────────────────────────────────────────────

function checkGuardrails(hypothetical) {
  const metaObjective = normalizeObjective(hypothetical.objective);
  const dailyBudgetCents = hypothetical.budget_cents || 0;
  const draft = {
    objective: metaObjective,
    budget_total_cents: dailyBudgetCents,
    ad_sets: [{ name: "Broad", budget_cents: dailyBudgetCents, targeting: {}, optimization_event: metaObjective }],
  };
  const result = runGuardrails(draft, { budgetTier: getBudgetTier(dailyBudgetCents) });
  if (result.pass) return null;
  return {
    field: "budget_cents",
    message: result.error || "Plan does not meet Meta's minimum requirements.",
  };
}

function normalizeObjective(obj) {
  if (!obj) return "OUTCOME_LEADS";
  const upper = obj.toString().toUpperCase();
  return upper.startsWith("OUTCOME_") ? upper : `OUTCOME_${upper}`;
}

function deepClone(plan) {
  return plan == null ? {} : JSON.parse(JSON.stringify(plan));
}

function applyChanges(plan, changes) {
  for (const c of changes) {
    setNested(plan, c.field, c.newValue);
  }
  return plan;
}

function setNested(obj, path, value) {
  const keys = path.split(".");
  const lastKey = keys.pop();
  let cursor = obj;
  for (const k of keys) {
    if (cursor[k] == null || typeof cursor[k] !== "object") cursor[k] = {};
    cursor = cursor[k];
  }
  cursor[lastKey] = value;
  return obj;
}
