"use client";

import { PencilSquareIcon } from "@heroicons/react/24/outline";
import MetricHighlight from "./MetricHighlight";

export default function MetricCardsRow({ dashboard, onEdit }) {
  if (!dashboard) return null;

  const { totalSpendCents, durationDays, dailyBudgetDisplay, targetRoas, targetCpaCents } = dashboard;

  const targetLabel = targetRoas ? "Target ROAS" : targetCpaCents ? "Target CPA" : null;
  const targetValue = targetRoas
    ? `${targetRoas.toFixed(1)}x`
    : targetCpaCents
      ? `$${Math.round(targetCpaCents / 100)}`
      : null;

  return (
    <div className="relative">
      {onEdit && (
        <button
          type="button"
          onClick={onEdit}
          className="absolute -top-1 -right-1 p-2.5 text-slate hover:text-ink transition-colors z-10"
          aria-label="Edit budget"
        >
          <PencilSquareIcon className="w-4 h-4" />
        </button>
      )}
      <div
        className={`grid ${targetLabel ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3"} gap-3`}
        role="group"
        aria-label="Campaign metrics"
      >
        <MetricHighlight label="Total Spend" value={`$${Math.round(totalSpendCents / 100)}`} aria-label={`Total Spend: $${Math.round(totalSpendCents / 100)}`} />
        <MetricHighlight label="Duration" value={`${durationDays} days`} aria-label={`Duration: ${durationDays} days`} />
        <MetricHighlight label="Daily Budget" value={dailyBudgetDisplay} aria-label={`Daily Budget: ${dailyBudgetDisplay}`} />
        {targetLabel && <MetricHighlight label={targetLabel} value={targetValue} aria-label={`${targetLabel}: ${targetValue}`} />}
      </div>
    </div>
  );
}
