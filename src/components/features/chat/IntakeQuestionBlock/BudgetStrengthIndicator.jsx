"use client";

import { useState } from "react";
import { ChevronDownIcon, ExclamationTriangleIcon, ShieldCheckIcon, BoltIcon } from "@heroicons/react/24/outline";

const TIERS = {
  stuck: { label: "Tight budget", color: "text-apricot", borderColor: "border-apricot/20", bgColor: "bg-apricot/5", Icon: ExclamationTriangleIcon },
  slow: { label: "Testing budget", color: "text-amber-600", borderColor: "border-amber-200/50", bgColor: "bg-amber-50/50", Icon: ShieldCheckIcon },
  exits: { label: "Strong budget", color: "text-emerald-600", borderColor: "border-emerald-200/50", bgColor: "bg-emerald-50/50", Icon: BoltIcon },
};

const fmtD = (cents) => `$${Math.round(cents / 100)}`;
const fmtComma = (cents) => `$${Math.round(cents / 100).toLocaleString()}`;
const EVT = { OUTCOME_SALES: "sale", OUTCOME_LEADS: "lead", OUTCOME_TRAFFIC: "click" };

function buildVerdict(learningStatus, days, scenario) {
  if (learningStatus === "exits") return "Your Phase 1 budget gives Meta enough data to learn quickly.";
  if (learningStatus === "slow") return "Phase 1 will take longer, but you'll get real data on what works.";
  if (scenario === "cant_cover_phase1") return "Your budget doesn't cover a full learning phase. We'll spend it over 7 days to get as much signal as possible.";
  if (days > 30) return "Meta will likely stall before finding your buyers at this budget.";
  if (days) return `Meta needs about ${days} days to figure out your audience.`;
  return "Not enough data for Meta to find your audience.";
}

function buildBudgetTip(learningStatus, evt) {
  if (learningStatus === "exits")
    return "You have enough budget for Meta to learn quickly. Costs should drop within the first week as it finds your best buyers.";
  if (learningStatus === "slow")
    return `You'll get fewer ${evt}s per week so Meta takes longer to optimize, but you'll still get real data on what creative and audiences perform.`;
  return `You can still test at this budget, but Meta may struggle to get enough ${evt}s to learn. Consider starting here to validate your offer, then scaling up once you see early results.`;
}

export default function BudgetStrengthIndicator({
  learningStatus, impact, objectiveKey,
  industryCategory, priceCents, cpaSource, phasedPlan,
}) {
  const [expanded, setExpanded] = useState(false);
  const [tipsExpanded, setTipsExpanded] = useState(false);
  const tier = TIERS[learningStatus] || TIERS.stuck;
  const { Icon, color, borderColor, bgColor } = tier;

  const evt = EVT[objectiveKey] || "sale";
  const weekly = impact ? Math.round(impact.estimatedWeeklyEvents) : 0;
  const cpe = impact ? fmtD(impact.costPerEventCents) : "$0";
  const recDaily = impact ? fmtComma(impact.blotRecommendedDailyCents) : "$0";
  const verdict = impact ? buildVerdict(learningStatus, impact.daysToExitLearning, phasedPlan?.scenario) : "";

  const isPixelBlend = cpaSource === "pixel_blend";
  const isProductSpecific = impact?.cpaSource === "product_roas";
  const benchmarkRoas = isProductSpecific && priceCents && impact.costPerEventCents
    ? (priceCents / impact.costPerEventCents).toFixed(1)
    : null;
  const industryLabel = industryCategory || "your industry";
  const cpaLabel = isPixelBlend
    ? "Based on your pixel data and industry averages"
    : `in ${industryLabel}`;

  return (
    <div className={`rounded-lg border ${borderColor} ${bgColor}`}>
      <button type="button" onClick={() => setExpanded((v) => !v)}
        className="w-full flex items-center gap-2.5 px-3 py-2.5 text-left">
        <Icon className={`w-4 h-4 shrink-0 ${color}`} />
        <div className="flex-1 min-w-0">
          <p className={`text-[13px] font-medium leading-snug ${color}`}>{tier.label}</p>
          <p className="text-[12px] leading-snug text-ink/50">
            About {weekly} {evt}{weekly !== 1 ? "s" : ""}/week at your budget
          </p>
        </div>
        <ChevronDownIcon className={`w-3.5 h-3.5 shrink-0 text-ink/30 transition-transform duration-200 ${expanded ? "rotate-180" : ""}`} />
      </button>

      {expanded && impact && (
        <div className="px-3 pb-2.5 pl-[38px] space-y-2">
          <ul className="space-y-0.5">
            <li className="text-[12px] leading-snug text-ink/50 flex items-start gap-1.5">
              <span className="shrink-0 mt-1 w-1 h-1 rounded-full bg-ink/20" />
              Each {evt} costs about {cpe} to acquire {cpaLabel}
            </li>
            <li className="text-[12px] leading-snug text-ink/50 flex items-start gap-1.5">
              <span className="shrink-0 mt-1 w-1 h-1 rounded-full bg-ink/20" />
              Meta needs 50 {evt}s/week to optimize. You're at {weekly}.
            </li>
            <li className="text-[12px] leading-snug text-ink/50 flex items-start gap-1.5">
              <span className="shrink-0 mt-1 w-1 h-1 rounded-full bg-ink/20" />
              {verdict}
            </li>
          </ul>

          <div>
            <button type="button" onClick={() => setTipsExpanded((v) => !v)}
              className="flex items-center gap-1 text-[11px] font-medium text-ink/40 hover:text-ink/60 transition-colors">
              <span>Tips</span>
              <ChevronDownIcon className={`w-3 h-3 transition-transform duration-200 ${tipsExpanded ? "rotate-180" : ""}`} />
            </button>
            {tipsExpanded && (
              <ul className="space-y-0.5 pt-1">
                <li className="text-[11px] leading-snug text-ink/40 flex items-start gap-1.5">
                  <span className="shrink-0 mt-1 w-1 h-1 rounded-full bg-ink/20" />
                  <span className="font-mono">
                    {isProductSpecific
                      ? `${fmtD(priceCents)} price / ${benchmarkRoas}x ROAS = ${cpe} per ${evt} x 50 / 7 days = ${recDaily}/day`
                      : `${cpe} per ${evt} x 50 / 7 days = ${recDaily}/day`
                    }
                  </span>
                </li>
                <li className="text-[11px] leading-snug text-ink/40 flex items-start gap-1.5">
                  <span className="shrink-0 mt-1 w-1 h-1 rounded-full bg-ink/20" />
                  {buildBudgetTip(learningStatus, evt)}
                </li>
              </ul>
            )}
          </div>
        </div>
      )}

      <p className="px-3 pb-2.5 text-[12px] text-ink/50">
        To scale, Blot recommends <span className="font-medium text-ink">{recDaily}/day</span>
      </p>
    </div>
  );
}
