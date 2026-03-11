"use client";

/**
 * Today's token usage — simple progress bar, no history chart.
 */
export default function UsageChart({ today }) {
  return (
    <div className="mb-8">
      <h3 className="text-sm text-slate uppercase tracking-wide mb-3">Daily usage</h3>

      <div className="flex items-baseline gap-2 mb-4">
        <span className="text-2xl font-semibold text-ink">
          {today.used.toLocaleString()}
        </span>
        <span className="text-sm text-slate">
          / {today.cap.toLocaleString()} tokens today
        </span>
        <span className="text-xs text-slate ml-auto">
          {today.percentage}% used
        </span>
      </div>

      <div className="w-full h-2 bg-silver/30 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all ${
            today.percentage >= 90 ? "bg-apricot" : "bg-plum"
          }`}
          style={{ width: `${Math.min(today.percentage, 100)}%` }}
        />
      </div>
    </div>
  );
}
