"use client";

import { useState } from "react";
import { ChevronDownIcon, ExclamationTriangleIcon, ShieldCheckIcon, BoltIcon } from "@heroicons/react/24/outline";

const TIERS = {
  stuck: { label: "Tight budget", color: "text-apricot", Icon: ExclamationTriangleIcon },
  slow: { label: "Budget-friendly", color: "text-slate", Icon: ShieldCheckIcon },
  exits: { label: "Performance budget", color: "text-plum", Icon: BoltIcon },
};

const VERDICTS = {
  stuck: (days) => days > 30
    ? `At this pace, Meta would need ${days} days to figure out your audience. It will likely stall before that.`
    : days ? `At this pace, Meta needs ${days} days to figure out your audience.`
    : "Meta won't have enough data to figure out your audience.",
  slow: () => "Meta can work with this. Give it 2-3 weeks for your costs to come down.",
  exits: () => "Meta learns fast at this budget. Your costs drop within the first week.",
};

const fmtD = (cents) => `$${Math.round(cents / 100)}`;
const fmtComma = (cents) => `$${Math.round(cents / 100).toLocaleString()}`;
const EVT = { OUTCOME_SALES: "sale", OUTCOME_LEADS: "lead", OUTCOME_TRAFFIC: "click" };

export default function BudgetStrengthIndicator({
  learningStatus, impact, objectiveKey, dailyCents,
  industryCategory, priceCents, marginPercent,
}) {
  const [expanded, setExpanded] = useState(false);
  const tier = TIERS[learningStatus] || TIERS.stuck;
  const { Icon } = tier;

  const evt = EVT[objectiveKey] || "sale";
  const weekly = impact ? Math.round(impact.estimatedWeeklyEvents) : 0;
  const currentDaily = dailyCents ? fmtD(dailyCents) : "$0";
  const verdict = impact ? (VERDICTS[learningStatus] || VERDICTS.stuck)(impact.daysToExitLearning) : "";

  // Profit calculation (sales only, when we have price + margin)
  const weeklyProfit = computeWeeklyProfit({ objectiveKey, weekly, priceCents, marginPercent, dailyCents });

  // Recommendation breakdown
  const recDaily = impact ? fmtComma(impact.blotRecommendedDailyCents) : "$0";
  const cpe = impact ? fmtD(impact.costPerEventCents) : "$0";
  const industryLabel = industryCategory || "your industry";
  const isProductSpecific = impact?.cpaSource === "product_roas";
  // Derive ROAS from price / CPA (inverse of the formula used to compute CPA)
  const benchmarkRoas = isProductSpecific && priceCents && impact.costPerEventCents
    ? (priceCents / impact.costPerEventCents).toFixed(1)
    : null;

  return (
    <div className="rounded-lg border border-slate/15 bg-paper overflow-hidden">
      <button type="button" onClick={() => setExpanded((v) => !v)}
        className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-slate/5 transition-colors rounded-lg">
        <Icon className={`w-4 h-4 shrink-0 ${tier.color}`} />
        <span className={`text-[13px] font-medium ${tier.color} flex-1`}>{tier.label}</span>
        <ChevronDownIcon className={`w-3.5 h-3.5 text-slate/40 transition-transform ${expanded ? "rotate-180" : ""}`} />
      </button>

      {expanded && impact && (
        <div className="px-3 pb-3 ml-6 space-y-3">
          {/* Headline stats */}
          <div>
            <div className="flex items-baseline justify-between">
              <p className="text-[15px] font-semibold text-ink">
                {currentDaily}/day — {weekly} {evt}{weekly !== 1 ? "s" : ""}/week
              </p>
              {weeklyProfit !== null && <WeeklyProfitLine profit={weeklyProfit} />}
            </div>
            <p className="text-[12px] text-ink/50 leading-snug mt-1">{verdict}</p>
          </div>

          {/* Blot's recommendation */}
          <div className="rounded-md bg-slate/5 px-3 py-2.5 space-y-1.5">
            <p className="text-[13px] font-semibold text-ink">Blot&apos;s recommendation: {recDaily}/day</p>
            <p className="text-[12px] text-ink/60 leading-snug">
              Meta needs ~50 {evt}s/week to exit its learning phase and optimize your ads.
              {isProductSpecific
                ? <> At your <span className="font-medium">{fmtD(priceCents)}</span> price point, each {evt} costs ~<span className="font-medium">{cpe}</span> in <span className="font-medium">{industryLabel}</span> ({benchmarkRoas}x avg return on ad spend).</>
                : <> In <span className="font-medium">{industryLabel}</span>, each {evt} costs ~<span className="font-medium">{cpe}</span>.</>
              }
            </p>
            <p className="text-[11px] text-ink/40 font-mono leading-snug">
              {isProductSpecific
                ? `${fmtD(priceCents)} product ÷ ${benchmarkRoas}x ROAS = ${cpe}/${evt} × 50/wk ÷ 7 days = ${recDaily}/day`
                : `${cpe}/${evt} × 50/wk ÷ 7 days = ${recDaily}/day`
              }
            </p>
          </div>

          {/* Disclaimer */}
          <p className="text-[10px] text-ink/30 leading-snug">
            {isProductSpecific
              ? `Based on your product price and ${industryLabel} averages. Actual results vary by targeting, creative quality, and competition.`
              : `Based on industry averages for ${industryLabel}. Actual results vary by targeting, creative quality, and competition.`
            }
          </p>
        </div>
      )}
    </div>
  );
}

/* ── Helpers ── */

function computeWeeklyProfit({ objectiveKey, weekly, priceCents, marginPercent, dailyCents }) {
  if (objectiveKey !== "OUTCOME_SALES" || !priceCents || !marginPercent) return null;
  const weeklyRevenue = weekly * priceCents;
  const weeklyGrossProfit = weeklyRevenue * (marginPercent / 100);
  const weeklyAdSpend = dailyCents * 7;
  return Math.round((weeklyGrossProfit - weeklyAdSpend) / 100); // dollars
}

function WeeklyProfitLine({ profit }) {
  const isNeg = profit < 0;
  const color = isNeg ? "text-apricot" : "text-emerald-600";
  const sign = isNeg ? "-" : "+";
  const display = `${sign}$${Math.abs(profit).toLocaleString()}`;

  return (
    <p className={`text-[13px] font-medium ${color}`}>
      Est. weekly profit: {display}
    </p>
  );
}
