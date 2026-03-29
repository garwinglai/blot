"use client";

import { useState } from "react";
import { ExclamationTriangleIcon, ChevronDownIcon } from "@heroicons/react/24/outline";

const RISK_STYLES = {
  high: { border: "border-amber-500/30", bg: "bg-amber-50", icon: "text-amber-500" },
  moderate: { border: "border-amber-400/20", bg: "bg-amber-50/50", icon: "text-amber-400" },
};

/**
 * Unified viability warning — used in PlanCard (compact) and PlanBriefView (full).
 * @param {{ viability: object, variant?: "compact"|"full" }} props
 */
export default function ViabilityWarning({ viability, variant = "compact" }) {
  const [showAdvanced, setShowAdvanced] = useState(false);
  const riskStyle = RISK_STYLES[viability.learningPhaseRisk];
  if (!riskStyle) return null;

  const isFull = variant === "full";
  const isHigh = viability.learningPhaseRisk === "high";

  return (
    <div className={`rounded-lg border ${riskStyle.border} ${riskStyle.bg} ${isFull ? "p-4" : "p-3"}`}>
      <div className={`flex items-start ${isFull ? "gap-2.5" : "gap-2"}`}>
        <ExclamationTriangleIcon className={`${isFull ? "w-5 h-5" : "w-4 h-4"} ${riskStyle.icon} shrink-0 mt-0.5`} />
        <div className="min-w-0">
          {isFull && (
            <p className="text-sm font-medium text-ink">{isHigh ? "Budget Warning" : "Budget Note"}</p>
          )}
          <p className={`text-[13px] text-ink/80 leading-relaxed ${isFull ? "mt-1" : ""}`}>
            {viability.warning}
          </p>
          {viability.continueAsIsProjection && (
            <p className={`text-[12px] text-ink/60 mt-1.5 leading-relaxed`}>
              {viability.continueAsIsProjection}
            </p>
          )}
          {viability.remedies?.length > 0 && (
            <Remedies remedies={viability.remedies} recommendedObjective={viability.recommendedObjective} />
          )}
          {viability.advancedDetail && (
            <AdvancedToggle
              showAdvanced={showAdvanced}
              onToggle={() => setShowAdvanced((v) => !v)}
              detail={viability.advancedDetail}
            />
          )}
        </div>
      </div>
    </div>
  );
}

function Remedies({ remedies, recommendedObjective }) {
  return (
    <div className="mt-2.5">
      <p className="text-[12px] font-medium text-ink/70 mb-1">What you can do:</p>
      <ul className="space-y-1">
        {remedies.map((r, i) => {
          const isObjectiveRec = recommendedObjective && r === recommendedObjective.reason;
          return (
            <li key={i} className="text-[12px] text-slate leading-relaxed">
              {isObjectiveRec ? (
                <>
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-sky bg-sky/10 rounded px-1.5 py-0.5 mb-0.5">
                    Recommended: switch to {recommendedObjective.label}
                  </span>
                  <br />
                  <span className="text-slate/80">• {r}</span>
                </>
              ) : (
                <>• {r}</>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function AdvancedToggle({ showAdvanced, onToggle, detail }) {
  return (
    <div className="mt-2.5">
      <button
        type="button"
        onClick={onToggle}
        className="flex items-center gap-1 text-[11px] text-slate hover:text-ink/70 transition-colors"
      >
        <ChevronDownIcon className={`w-3 h-3 transition-transform ${showAdvanced ? "rotate-180" : ""}`} />
        Technical details
      </button>
      {showAdvanced && (
        <p className="text-[11px] text-slate/80 mt-1.5 leading-relaxed">{detail}</p>
      )}
    </div>
  );
}
