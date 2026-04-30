/**
 * 10 diagnosis rules — declarative array of { key, title, match, severity, prescription }.
 * match(healthScore, metrics) returns boolean.
 *
 * @deprecated since 5.0 — Legacy v4 diagnosis rules. v5 plans use the
 * diagnostic tree under src/services/analysis/v5/branches/. This array
 * continues to fire for v4 plans only via runDiagnosis (gated upstream in
 * processUser.js behind !isV5Plan(plan.plan_data)). Removed in v5.1 once
 * v4 plans are migrated or sunset per master §23.
 */

import { FATIGUE_THRESHOLDS } from "@/playbooks/creativeFatiguePlaybook";

export const DIAGNOSIS_RULES = [
  {
    key: "learning_hold",
    title: "Learning phase — hold",
    severity: "info",
    prescription: "No action needed. Wait for Meta to finish learning before evaluating.",
    match: (hs, m) => m.effectiveStatus && ["LEARNING", "LEARNING_LIMITED"].includes(m.effectiveStatus.toUpperCase()),
  },
  {
    key: "statistically_dead",
    title: "Campaign not converting",
    severity: "critical",
    prescription: "Consider pausing this campaign. Spend exceeds 2x target CPA with zero conversions.",
    match: (hs, m) => m.targetCPACents > 0 && m.totalConversions === 0 && m.totalSpendCents > m.targetCPACents * 2,
  },
  {
    key: "landing_page_problem",
    title: "Good clicks, poor conversions — landing page issue",
    severity: "warning",
    prescription: "Check landing page: load speed, mobile UX, CTA visibility, message match with ad copy.",
    match: (hs) => hs.benchmark?.status !== "below" && hs.funnel?.bottleneckStep === "purchase_rate",
  },
  {
    key: "checkout_friction",
    title: "Cart adds but low purchases — checkout friction",
    severity: "warning",
    prescription: "Review checkout flow: shipping costs, payment options, trust signals, surprise fees.",
    match: (hs) => {
      const details = hs.funnel?.details || [];
      const checkoutStep = details.find((d) => d.step === "purchase");
      return checkoutStep && checkoutStep.dropOff > 80;
    },
  },
  {
    key: "creative_fatigue",
    title: "Creative fatigue detected",
    severity: "warning",
    prescription: "Rotate creatives. Suggest 2-3 new angles from different hook patterns.",
    match: (hs, m) =>
      m.avgFrequency >= FATIGUE_THRESHOLDS.FREQ_PROSPECTING &&
      m.ctrChangePct < -FATIGUE_THRESHOLDS.CTR_DECLINE_EARLY_PCT,
  },
  {
    key: "audience_saturation",
    title: "Audience saturation — rising costs",
    severity: "warning",
    prescription: "Expand audience or go broader. CPM is rising while engagement drops.",
    match: (hs, m) =>
      m.cpmChangePct > 10 && m.ctrChangePct < -5 && m.avgFrequency > 3,
  },
  {
    key: "demographic_waste",
    title: "High-cost demographic segment",
    severity: "watch",
    prescription: "Consider excluding the wasteful demographic segment or reducing budget allocation.",
    match: (hs) => {
      const wasteful = hs.segment?.wasteful || [];
      return wasteful.some((w) => w.breakdownType === "age" || w.breakdownType === "gender");
    },
  },
  {
    key: "placement_waste",
    title: "High-cost placement",
    severity: "watch",
    prescription: "Consider excluding the underperforming placement.",
    match: (hs) => {
      const wasteful = hs.segment?.wasteful || [];
      return wasteful.some((w) => w.breakdownType === "placement" || w.breakdownType === "device");
    },
  },
  {
    key: "margin_issue",
    title: "Below break-even — possible margin/pricing issue",
    severity: "warning",
    prescription: "Campaign is unprofitable but ads are performing well. Review pricing, margins, or AOV.",
    match: (hs) =>
      hs.breakEven?.status === "below" &&
      hs.funnel?.status !== "bottleneck" &&
      hs.segment?.status !== "wasteful",
  },
  // Phase 4E: removed the simple scale_opportunity rule (1.5x ratio + composite healthy).
  // Proactive scaling moved to evaluateCheckpoints cron surface with the full
  // evaluateScaleReadiness() gate (ROAS, consecutive days, learning, frequency,
  // cooldown, delivery issues). Users get a notification + ApprovalCard when
  // every condition is met, not a diagnosis row.
];
