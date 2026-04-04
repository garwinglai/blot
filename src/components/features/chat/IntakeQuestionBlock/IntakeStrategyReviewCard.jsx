"use client";

import { useState, useMemo, useCallback } from "react";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import SmartTip from "./SmartTip";
import IntakeFooter from "./IntakeFooter";

const OBJECTIVE_OPTIONS = [
  { key: "OUTCOME_SALES", label: "Sales" },
  { key: "OUTCOME_LEADS", label: "Leads" },
  { key: "OUTCOME_TRAFFIC", label: "Traffic" },
  { key: "OUTCOME_AWARENESS", label: "Awareness" },
];

const CREATIVE_COUNTS = [1, 2, 3, 4, 5, 6];

const fmt = (cents) => `$${Math.round(cents / 100)}`;

/**
 * Strategy review step — Layer 1 (editable fields) + Layer 2 (expandable "why").
 * Shows Blot's recommendations with inline smart tips on override.
 */
export default function IntakeStrategyReviewCard({
  recommendations = {},
  product,
  budget,
  industryCategory,
  onSelect,
  onChatAbout,
  onPrev,
  disabled,
}) {
  const blotObjective = recommendations.suggestedObjective || "OUTCOME_SALES";
  const blotCreatives = recommendations.suggestedCreativeCount || 3;
  const marginPercent = product?.marginPercent || product?.margin_percent;
  const breakEvenRoas = marginPercent ? Math.round((1 / (marginPercent / 100)) * 100) / 100 : null;
  const blotRoasTarget = breakEvenRoas ? Math.round((breakEvenRoas * 1.3) * 10) / 10 : 2.5;

  const [objective, setObjective] = useState(blotObjective);
  const [roasTarget, setRoasTarget] = useState(blotRoasTarget);
  const [creativeCount, setCreativeCount] = useState(blotCreatives);
  const [expandedWhys, setExpandedWhys] = useState({});

  const toggleWhy = useCallback((key) => {
    setExpandedWhys((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  // Smart tip logic
  const dailyCents = budget?.dailyCents || 0;
  const objectiveTip = useMemo(() => {
    if (objective === blotObjective) return null;
    return `Blot recommended ${OBJECTIVE_OPTIONS.find((o) => o.key === blotObjective)?.label || blotObjective} based on your data. Switching may reduce optimization effectiveness.`;
  }, [objective, blotObjective]);

  const creativeTip = useMemo(() => {
    if (creativeCount === blotCreatives) return null;
    if (creativeCount > blotCreatives && dailyCents > 0) {
      const perCreative = Math.round(dailyCents / creativeCount);
      if (perCreative < 1000) {
        return `At ${fmt(dailyCents)}/day, running ${creativeCount} creatives means ~${fmt(perCreative)}/day per creative. That's likely not enough data to identify a winner within 2 weeks. We'd suggest ${blotCreatives} creatives at this budget.`;
      }
    }
    return null;
  }, [creativeCount, blotCreatives, dailyCents]);

  const handleConfirm = () => {
    onSelect?.({
      objective,
      roasTarget,
      creativeCount,
      blotRecommendations: { objective: blotObjective, roasTarget: blotRoasTarget, creativeCount: blotCreatives },
    });
  };

  // "Why" explanations
  const whyObjective = recommendations.reasoning || `Based on your funnel data and product margins, ${OBJECTIVE_OPTIONS.find((o) => o.key === blotObjective)?.label} campaigns are the best fit for your business stage.`;
  const whyRoas = breakEvenRoas
    ? `Your break-even ROAS is ${breakEvenRoas}x (from ${marginPercent}% margin). We target ${blotRoasTarget}x to ensure profitability with a 30% buffer.`
    : "Using industry average as a baseline. Add your product margins for a more accurate target.";
  const whyCreatives = `At ${fmt(dailyCents)}/day, ${blotCreatives} creatives gives each one ~${fmt(Math.round(dailyCents / blotCreatives))}/day — enough to get statistically meaningful results within 2 weeks.`;

  return (
    <div className="space-y-4">
      <p className="text-[13px] text-slate">Review Blot's recommendations. Edit anything you'd like to change.</p>

      {/* Objective */}
      <StrategyField label="Campaign objective" whyText={whyObjective} expanded={expandedWhys.objective} onToggleWhy={() => toggleWhy("objective")}>
        <div className="flex flex-wrap gap-1.5">
          {OBJECTIVE_OPTIONS.map((opt) => (
            <button
              key={opt.key}
              type="button"
              onClick={() => setObjective(opt.key)}
              disabled={disabled}
              className={`px-3 py-1.5 rounded-full text-[13px] font-medium border transition-colors ${
                objective === opt.key
                  ? "bg-ink text-paper border-ink"
                  : "border-slate/20 text-ink hover:border-slate/40"
              }`}
            >
              {opt.label}
              {opt.key === blotObjective && objective !== opt.key && (
                <span className="ml-1 text-[10px] opacity-50">rec</span>
              )}
            </button>
          ))}
        </div>
        {objectiveTip && <SmartTip message={objectiveTip} onRevert={() => setObjective(blotObjective)} />}
      </StrategyField>

      {/* Budget confirmation */}
      <StrategyField label="Budget" whyText={`${fmt(dailyCents)}/day for ${budget?.durationDays || 14} days = ${fmt(dailyCents * (budget?.durationDays || 14))} total.`} expanded={expandedWhys.budget} onToggleWhy={() => toggleWhy("budget")}>
        <p className="text-[15px] font-medium text-ink">{budget?.label || `${fmt(dailyCents)}/day`}</p>
      </StrategyField>

      {/* ROAS target */}
      <StrategyField label="Target ROAS" whyText={whyRoas} expanded={expandedWhys.roas} onToggleWhy={() => toggleWhy("roas")}>
        <div className="flex items-center gap-2">
          <input
            type="number"
            min={1}
            max={10}
            step={0.1}
            value={roasTarget}
            onChange={(e) => setRoasTarget(Number(e.target.value))}
            disabled={disabled}
            className="w-20 px-2 py-1.5 text-[14px] font-medium border border-slate/20 rounded-md text-center focus:border-sky focus:ring-1 focus:ring-sky/30 outline-none"
          />
          <span className="text-[13px] text-slate">x return for every $1 spent</span>
        </div>
      </StrategyField>

      {/* Creative count */}
      <StrategyField label="Creatives to test" whyText={whyCreatives} expanded={expandedWhys.creatives} onToggleWhy={() => toggleWhy("creatives")}>
        <div className="flex gap-1.5">
          {CREATIVE_COUNTS.map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setCreativeCount(n)}
              disabled={disabled}
              className={`w-9 h-9 rounded-lg text-[13px] font-medium border transition-colors ${
                creativeCount === n
                  ? "bg-ink text-paper border-ink"
                  : "border-slate/20 text-ink hover:border-slate/40"
              }`}
            >
              {n}
            </button>
          ))}
        </div>
        {creativeTip && <SmartTip message={creativeTip} onRevert={() => setCreativeCount(blotCreatives)} />}
      </StrategyField>

      <IntakeFooter
        onBack={onPrev}
        onChatAbout={onChatAbout}
        onContinue={handleConfirm}
        disabled={disabled}
      />
    </div>
  );
}

function StrategyField({ label, children, whyText, expanded, onToggleWhy }) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-[13px] font-medium text-ink">{label}</span>
        {whyText && (
          <button
            type="button"
            onClick={onToggleWhy}
            className="flex items-center gap-1 text-[11px] text-slate/50 hover:text-slate/70 transition-colors"
          >
            Why this?
            <ChevronDownIcon className={`w-3 h-3 transition-transform ${expanded ? "rotate-180" : ""}`} />
          </button>
        )}
      </div>
      {children}
      {expanded && whyText && (
        <p className="text-[12px] text-slate/60 leading-snug px-2 py-1.5 bg-slate/3 rounded-md">{whyText}</p>
      )}
    </div>
  );
}
