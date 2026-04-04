"use client";

import { ShieldCheckIcon } from "@heroicons/react/24/outline";

export default function SafetyNet({ dashboard }) {
  if (!dashboard?.safetyRules) return null;

  const { safetyRules, dailyDollars } = dashboard;

  return (
    <div>
      <div className="flex items-center gap-2 mb-3">
        <ShieldCheckIcon className="w-4.5 h-4.5 text-emerald-600" />
        <h4 className="text-sm font-medium text-ink">Safety Net</h4>
      </div>
      <p className="text-[13px] text-ink/60 mb-3">
        Blot monitors your campaign and automatically intervenes if performance drops.
      </p>
      <div className="border border-slate/12 rounded-lg divide-y divide-slate/8">
        {safetyRules.map((rule, i) => (
          <div key={i} className="px-4 py-3">
            <p className="text-sm text-ink/80">
              If <span className="font-medium text-ink">{rule.signal}</span>{" "}
              {rule.threshold} &rarr;{" "}
              <span className="font-medium text-ink">{rule.action}</span>
            </p>
            <p className="text-[12px] text-slate mt-1">
              Max exposure: ${Math.round(rule.maxExposureCents / 100)}{" "}
              <span className="text-slate/60">
                (${dailyDollars}/day &times; {rule.days} days)
              </span>
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
