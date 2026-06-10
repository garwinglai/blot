"use client";

/**
 * Renders the acquisition funnel from health.funnel_signal. Each stage shows its
 * count and the conversion rate from the prior stage; the localized leak
 * (bottleneck) is flagged so the eye lands on where the money is leaving.
 */
export default function FunnelBreakdown({ funnel }) {
  const stages = funnel?.stages || [];
  if (!stages.length) return null;
  const bottleneckStage = funnel?.bottleneck?.stage || null;
  const maxCount = Math.max(...stages.map((s) => s.count || 0), 1);

  return (
    <div className="mt-6">
      <h3 className="text-[13px] font-semibold text-ink mb-3">The funnel</h3>
      <div className="space-y-1.5">
        {stages.map((s) => {
          const isLeak = s.key === bottleneckStage;
          const widthPct = Math.max(6, Math.round(((s.count || 0) / maxCount) * 100));
          return (
            <div key={s.key} className="flex items-center gap-3">
              <div className="w-32 shrink-0 text-right text-[12px] text-slate/70">{s.label}</div>
              <div className="flex-1 h-7 rounded-md bg-slate/5 overflow-hidden relative">
                <div
                  className={`h-full rounded-md ${isLeak ? "bg-apricot/30" : "bg-plum/15"}`}
                  style={{ width: `${widthPct}%` }}
                />
                <div className="absolute inset-0 flex items-center px-2 gap-2">
                  <span className="text-[12px] font-medium text-ink">{(s.count || 0).toLocaleString()}</span>
                  {s.rate != null && (
                    <span className={`text-[11px] ${isLeak ? "text-apricot" : "text-slate/55"}`}>
                      {(s.rate * 100).toFixed(s.rate < 0.1 ? 1 : 0)}%
                    </span>
                  )}
                  {isLeak && <span className="text-[10px] font-medium text-apricot ml-auto">biggest drop</span>}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
