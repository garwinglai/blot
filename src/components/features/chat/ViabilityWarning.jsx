"use client";

import { useState } from "react";
import { ExclamationTriangleIcon, CheckCircleIcon, ChevronDownIcon } from "@heroicons/react/24/outline";

const RISK_STYLES = {
  high: { border: "border-amber-500/30", bg: "bg-amber-50", icon: "text-amber-500" },
};

/**
 * Unified viability display — handles healthy and high risk states.
 * Used in PlanCard (compact) and PlanBriefView (full).
 * @param {{ viability: object, variant?: "compact"|"full" }} props
 */
export default function ViabilityWarning({ viability, variant = "compact", onAction }) {
  const [showRemedies, setShowRemedies] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);

  if (!viability) return null;

  const isFull = variant === "full";

  // Healthy state
  if (viability.learningPhaseRisk === "healthy") {
    return (
      <div className={`rounded-lg border border-emerald-500/20 bg-emerald-50/50 ${isFull ? "p-3" : "p-2.5"}`}>
        <div className="flex items-center gap-2">
          <CheckCircleIcon className="w-4 h-4 text-emerald-500 shrink-0" />
          <p className="text-[13px] text-ink/70">Your budget looks good — Meta should have enough data to optimize your ads.</p>
        </div>
      </div>
    );
  }

  // Warning state
  const riskStyle = RISK_STYLES[viability.learningPhaseRisk];
  if (!riskStyle) return null;

  // Merge budget recommendation into remedies list
  const budgetRemedy = viability.recommendedBudgetCents
    ? { type: "budget", label: `Increase budget to $${Math.ceil(viability.recommendedBudgetCents / 100)}/day`, detail: "This would give Meta enough data to exit its learning phase and start optimizing." }
    : null;
  const allRemedies = [...(viability.remedies || []), ...(budgetRemedy ? [budgetRemedy] : [])];

  return (
    <div className={`rounded-lg border ${riskStyle.border} ${riskStyle.bg} ${isFull ? "p-4" : "p-3"}`}>
      <div className={`flex items-start ${isFull ? "gap-2.5" : "gap-2"}`}>
        <ExclamationTriangleIcon className={`${isFull ? "w-5 h-5" : "w-4 h-4"} ${riskStyle.icon} shrink-0 mt-0.5`} />
        <div className="min-w-0">
          {isFull && (
            <p className="text-sm font-medium text-ink">Budget Warning</p>
          )}
          <p className={`text-[13px] text-ink/80 leading-relaxed ${isFull ? "mt-1" : ""}`}>
            {viability.warning}
          </p>
          {allRemedies.length > 0 && (
            <CollapsibleSection
              label="What you can do"
              open={showRemedies}
              onToggle={() => setShowRemedies((v) => !v)}
            >
              <Remedies remedies={allRemedies} onAction={onAction} />
            </CollapsibleSection>
          )}
          {viability.advancedDetail && (
            <CollapsibleSection
              label="How we calculated this"
              open={showAdvanced}
              onToggle={() => setShowAdvanced((v) => !v)}
            >
              <p className="text-[11px] text-slate/80 mt-1.5 leading-relaxed">{viability.advancedDetail}</p>
            </CollapsibleSection>
          )}
        </div>
      </div>
    </div>
  );
}

function CollapsibleSection({ label, open, onToggle, children }) {
  return (
    <div className="mt-2.5">
      <button
        type="button"
        onClick={onToggle}
        className="flex items-center gap-1 text-[11px] text-slate hover:text-ink/70 transition-colors"
      >
        <ChevronDownIcon className={`w-3 h-3 transition-transform ${open ? "rotate-180" : ""}`} />
        {label}
      </button>
      {open && <div className="mt-1.5">{children}</div>}
    </div>
  );
}

function Remedies({ remedies, onAction }) {
  return (
    <ul className="space-y-2">
      {remedies.map((r, i) => {
        const label = typeof r === "string" ? r : r.label;
        const detail = typeof r === "string" ? null : r.detail;
        const isObjective = typeof r === "object" && r.type === "objective";
        const isActionable = onAction && typeof r === "object" && (r.type === "objective" || r.type === "budget");

        return (
          <li key={i} className="text-[12px] text-slate leading-relaxed">
            {isActionable ? (
              <button
                type="button"
                onClick={() => onAction(r)}
                className={`inline-flex items-center gap-1 text-[11px] font-medium rounded px-1.5 py-0.5 transition-colors ${
                  isObjective
                    ? "text-sky bg-sky/10 hover:bg-sky/20"
                    : "text-ink/70 bg-slate/10 hover:bg-slate/20"
                }`}
              >
                {label} →
              </button>
            ) : isObjective ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-sky bg-sky/10 rounded px-1.5 py-0.5">
                Recommended: {label}
              </span>
            ) : (
              <span className="font-medium text-ink/70">{label}</span>
            )}
            {detail && (
              <p className="text-[11px] text-slate/80 mt-0.5 leading-relaxed">{detail}</p>
            )}
          </li>
        );
      })}
    </ul>
  );
}
