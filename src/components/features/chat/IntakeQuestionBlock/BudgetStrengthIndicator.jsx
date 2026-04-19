"use client";

import { useState } from "react";
import { ChevronDownIcon, CheckCircleIcon, ExclamationTriangleIcon, ScaleIcon } from "@heroicons/react/24/outline";
import { EVENT_NAMES } from "@/playbooks/objectivePlacementPlaybook";

const fmt = (cents) => `$${Math.round(cents / 100).toLocaleString()}`;

// Verdict styling — visual mapping for green / amber / red profitability outcomes.
const VERDICT_STYLES = {
  green: {
    Icon: CheckCircleIcon,
    color: "text-emerald-600",
    dot: "bg-emerald-400",
    label: "Profitable at industry performance",
  },
  amber: {
    Icon: ScaleIcon,
    color: "text-amber-600",
    dot: "bg-amber-400",
    label: "Marginal — could go either way",
  },
  red: {
    Icon: ExclamationTriangleIcon,
    color: "text-apricot",
    dot: "bg-red-400",
    label: "Not profitable at industry performance",
  },
};

/**
 * Budget step indicator — verdict-first profitability with secondary learning phase signal.
 *
 * The headline (green/amber/red verdict + projected profit/loss per sale) is what
 * users actually need to decide. Events-per-week and Blot's minimum stay as supporting
 * context — they help advanced users understand learning phase economics.
 */
export default function BudgetStrengthIndicator({
  predictions,
  metricsSource,
  pastWeight,
  weeklyEvents,
  objectiveKey,
  blotMinimum,
  priceCents,
  industryCategory,
  historicalLearnings,
}) {
  return (
    <div className="space-y-3">
      {predictions && (
        <ProfitabilityVerdict
          predictions={predictions}
          priceCents={priceCents}
          metricsSource={metricsSource}
          pastWeight={pastWeight}
        />
      )}
      {historicalLearnings?.expectedCpaCents && (
        <HistoricalCpaLine learnings={historicalLearnings} />
      )}
      <LearningPhaseNote
        predictions={predictions}
        weeklyEvents={weeklyEvents}
        objectiveKey={objectiveKey}
        blotMinimum={blotMinimum}
        priceCents={priceCents}
        industryCategory={industryCategory}
      />
    </div>
  );
}

// Phase 4C: show the user's blended historical cost-per-result next to the
// break-even verdict. Confidence label is honest — one campaign is low, three
// completed SUCCESS campaigns is high.
function HistoricalCpaLine({ learnings }) {
  const { expectedCpaCents, expectedCpaConfidence, learningSummary } = learnings;
  const count = learningSummary?.campaign_count || 0;
  const label = learningSummary?.cost_label || "CPA";
  const campaignNoun = count === 1 ? "campaign" : "campaigns";
  return (
    <div className="rounded-lg bg-sky/5 border border-sky/15 px-3 py-2">
      <p className="text-[12px] text-ink/70 leading-snug">
        <span className="font-medium text-ink">Your historical {label}: ${Math.round(expectedCpaCents / 100)}</span>
        <span className="text-ink/50"> · {count} past {campaignNoun}{expectedCpaConfidence ? ` · ${expectedCpaConfidence} confidence` : ""}</span>
      </p>
    </div>
  );
}

function ProfitabilityVerdict({ predictions, priceCents, metricsSource, pastWeight }) {
  const [open, setOpen] = useState(false);
  const style = VERDICT_STYLES[predictions.verdict];
  if (!style) return null;
  const { Icon, color, label } = style;

  // Per-sale economics — easier mental model than total profit/loss across the campaign.
  const profitPerSaleCents = priceCents && predictions.projectedConversions > 0
    ? Math.round(predictions.projectedProfitCents / predictions.projectedConversions)
    : null;

  const headline = buildHeadline(predictions.verdict, profitPerSaleCents, predictions);
  const sourceCopy = buildSourceCopy(metricsSource, pastWeight);

  return (
    <div>
      <button type="button" onClick={() => setOpen(!open)}
        className="flex items-start gap-2 w-full text-left">
        <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${color}`} />
        <div className="flex-1 min-w-0">
          <p className={`text-[13px] font-medium leading-snug ${color}`}>{label}</p>
          <p className="text-[12px] leading-snug text-ink/60 mt-0.5">{headline}</p>
        </div>
        <ChevronDownIcon className={`w-3.5 h-3.5 text-ink/30 shrink-0 mt-1 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="pl-6 pt-2 space-y-1.5">
          <BreakdownLine label="Projected sales" value={`${predictions.projectedConversions.toLocaleString()}`} />
          <BreakdownLine label="Projected revenue" value={fmt(predictions.projectedRevenueCents)} />
          <BreakdownLine label="Total spend" value={fmt(predictions.totalSpendCents)} />
          <BreakdownLine label="Projected profit/loss" value={fmt(predictions.projectedProfitCents)} highlight={predictions.verdict} />
          <BreakdownLine label="Break-even ROAS" value={`${predictions.breakEvenRoas}x`} />
          <BreakdownLine label="Projected ROAS" value={`${predictions.projectedRoas}x`} highlight={predictions.verdict} />
          <p className="text-[10px] text-ink/40 pt-1">
            {sourceCopy}
          </p>
        </div>
      )}

      {predictions.verdict !== "green" && predictions.alternatives.length > 0 && (
        <Alternatives alternatives={predictions.alternatives} />
      )}
    </div>
  );
}

function buildSourceCopy(metricsSource, pastWeight) {
  if (metricsSource === "past_campaigns") {
    const pct = Math.round((pastWeight || 1) * 100);
    return `Calibrated from your past Meta campaign data (${pct}% your data, ${100 - pct}% industry baseline). Real performance varies.`;
  }
  if (metricsSource === "blend") {
    const pct = Math.round((pastWeight || 0) * 100);
    return `Blended from your past Meta data (${pct}%) and industry averages (${100 - pct}%). More events from past campaigns will increase your data's weight. Real performance varies.`;
  }
  return "Based on industry-average CPM, click-through rate, and conversion rate for your category. Real performance varies.";
}

function BreakdownLine({ label, value, highlight }) {
  const valueColor = highlight === "green" ? "text-emerald-600"
    : highlight === "red" ? "text-apricot"
    : highlight === "amber" ? "text-amber-600"
    : "text-ink/70";
  return (
    <div className="flex items-center justify-between text-[11px]">
      <span className="text-ink/40">{label}</span>
      <span className={`font-medium tabular-nums ${valueColor}`}>{value}</span>
    </div>
  );
}

function Alternatives({ alternatives }) {
  return (
    <div className="pl-6 pt-2 space-y-1">
      <p className="text-[11px] text-ink/40 uppercase tracking-wide font-medium">What would help</p>
      <ul className="space-y-1">
        {alternatives.map((alt, i) => (
          <li key={i} className="text-[12px] leading-snug text-ink/60 flex items-start gap-1.5">
            <span className="shrink-0 mt-1.5 w-1 h-1 rounded-full bg-ink/30" />
            {alt.description}
          </li>
        ))}
      </ul>
    </div>
  );
}

function LearningPhaseNote({
  predictions, weeklyEvents, objectiveKey, blotMinimum, priceCents, industryCategory,
}) {
  // When predictions are available, learning phase is supporting context — collapsed
  // by default. When predictions are missing (no margin/AOV), it's the only signal we
  // can show, so it's surfaced more prominently as a fallback.
  const hasPredictions = !!predictions;
  const eventName = EVENT_NAMES[objectiveKey] || "results";
  const blotDailyCents = Math.ceil(blotMinimum.totalBudgetCents / 7);

  if (hasPredictions) {
    return (
      <p className="text-[11px] text-ink/40 leading-snug">
        At this budget Meta will see ~{Math.round(weeklyEvents)} {eventName} per week (50+ is optimal for learning).
        Blot recommends at least {fmt(blotDailyCents)}/day for full optimization.
      </p>
    );
  }

  // Fallback — no profitability data, surface the learning-phase signal as the headline
  return (
    <div className="flex items-start gap-2">
      <span className="w-2 h-2 rounded-full bg-slate/40 shrink-0 mt-1.5" />
      <p className="text-[12px] leading-snug text-ink/60">
        Add product price and margin to see whether this budget is profitable.
        For now: ~{Math.round(weeklyEvents)} {eventName}/week at this spend.
        Blot recommends at least {fmt(blotDailyCents)}/day.
      </p>
    </div>
  );
}

function buildHeadline(verdict, profitPerSaleCents, predictions) {
  if (profitPerSaleCents == null) {
    // No conversions projected — fall back to total profit/loss framing
    return `${fmt(Math.abs(predictions.projectedProfitCents))} ${predictions.projectedProfitCents >= 0 ? "profit" : "loss"} projected over your spend.`;
  }
  if (verdict === "green") {
    return `Projected ${fmt(profitPerSaleCents)} profit per sale (${predictions.projectedConversions} sales over your spend).`;
  }
  if (verdict === "amber") {
    return `Roughly break-even per sale — small changes could tip this either way.`;
  }
  // red
  return `Projected ${fmt(Math.abs(profitPerSaleCents))} loss per sale at industry-average performance.`;
}
