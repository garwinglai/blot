"use client";

import { funnelStages, audienceContext } from "./funnelStages";

// Precise, comma-grouped counts — the funnel is the data, so we don't abbreviate.
function fmtCount(n) {
  return (n ?? 0).toLocaleString();
}

// Step rate: one decimal where precision reads (under 10%, e.g. CTR), but no
// redundant trailing ".0" — 9.0% shows as 9%, 1.8% stays 1.8%.
function fmtRate(rate) {
  if (rate == null) return null;
  if (rate >= 10) return `${Math.round(rate)}%`;
  const r = Math.round(rate * 10) / 10;
  return `${r % 1 === 0 ? r.toFixed(0) : r.toFixed(1)}%`;
}

/**
 * FlowBar — the objective-aware conversion funnel (compact).
 *
 * Each stage is a row: label · proportional bar · count · (step rate). The
 * rate is the conversion from the stage above, shown in its own fixed-width
 * column to the right of the count so every number stays aligned — the first
 * stage just has an empty rate slot. Data only; Blot explains it in chat.
 */
export default function FlowBar({ insights, objective, className = "" }) {
  const stages = funnelStages(insights, objective);
  const audience = audienceContext(insights);
  if (!stages.length) {
    return <p className={`text-xs text-slate/60 ${className}`}>No funnel data yet.</p>;
  }

  const max = stages[0].value || 1;

  return (
    <div className={`space-y-3 ${className}`}>
      {/* Reach and frequency sit ABOVE the funnel, not in it: impressions =
          reach x frequency, so a step between them would show a drop-off where
          nobody dropped. They answer "how many people, how often". */}
      {audience && (
        <p className="text-[10px] uppercase tracking-wide text-slate/60">
          {fmtCount(audience.reach)} people reached
          {audience.frequency ? ` · seen ${audience.frequency.toFixed(1)}x each` : ""}
        </p>
      )}
      {stages.map((s) => {
        const pct = max ? (s.value / max) * 100 : 0;
        const rate = fmtRate(s.rate);
        return (
          <div key={s.label} className="space-y-1">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[10px] uppercase tracking-wide text-slate/60 truncate">
                {s.label}
              </span>
              <div className="shrink-0 flex items-baseline gap-1.5">
                <span className="text-xs font-medium text-ink tabular-nums">
                  {fmtCount(s.value)}
                </span>
                {rate && (
                  <span className="text-[11px] text-slate tabular-nums">({rate})</span>
                )}
              </div>
            </div>
            <div className="h-1.5 rounded-full bg-silver/15 overflow-hidden">
              <div
                className="h-full rounded-full bg-plum"
                style={{ width: `${pct}%`, minWidth: s.value > 0 ? "0.375rem" : 0 }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
