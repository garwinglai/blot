"use client";

import { useState } from "react";
import { useMetaAccountSummary } from "@/hooks/meta/useMetaInsights";
import { extractActionValue, ACTION_TYPES, DATE_PRESETS } from "@/services/meta/insights";

const PRESET_OPTIONS = [
  { label: "Last 7d", value: DATE_PRESETS.LAST_7_DAYS },
  { label: "Last 30d", value: DATE_PRESETS.LAST_30_DAYS },
  { label: "Last 90d", value: DATE_PRESETS.LAST_90_DAYS },
];

const FUNNEL_STEPS = [
  { key: ACTION_TYPES.LANDING_PAGE_VIEW, label: "Landing Page" },
  { key: ACTION_TYPES.VIEW_CONTENT, label: "View Content" },
  { key: ACTION_TYPES.ADD_TO_CART, label: "Add to Cart" },
  { key: ACTION_TYPES.INITIATE_CHECKOUT, label: "Checkout" },
  { key: ACTION_TYPES.PURCHASE, label: "Purchase" },
];

export default function MetaFunnelSection() {
  const [datePreset, setDatePreset] = useState(DATE_PRESETS.LAST_30_DAYS);
  const { insights, isLoading, error } = useMetaAccountSummary(datePreset);

  if (isLoading) return <SectionSkeleton />;
  if (error) return <SectionError />;

  const row = insights?.[0];
  const actions = row?.actions || row?.raw?.actions || [];

  const funnelData = FUNNEL_STEPS.map((step) => ({
    ...step,
    count: extractActionValue(actions, step.key),
  }));

  const hasData = funnelData.some((s) => s.count > 0);

  return (
    <div className="rounded-lg border border-slate/15 p-3">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-medium text-ink">Meta Conversion Funnel</h3>
        <DatePresetSelector value={datePreset} onChange={setDatePreset} />
      </div>

      {!hasData ? (
        <p className="text-xs text-slate">No conversion data yet for this period.</p>
      ) : (
        <FunnelDisplay steps={funnelData} />
      )}
    </div>
  );
}

function FunnelDisplay({ steps }) {
  return (
    <div className="space-y-1">
      {steps.map((step, i) => {
        const prevCount = i > 0 ? steps[i - 1].count : null;
        const dropOff = prevCount && prevCount > 0
          ? Math.round(((prevCount - step.count) / prevCount) * 100)
          : null;

        return (
          <div key={step.key}>
            {dropOff !== null && dropOff > 0 && (
              <div className="text-[10px] text-slate/60 text-center py-0.5">
                -{dropOff}% drop-off
              </div>
            )}
            <div className="flex items-center justify-between p-2 rounded-md bg-slate/5">
              <span className="text-xs text-ink">{step.label}</span>
              <span className="text-xs font-semibold text-ink">
                {step.count.toLocaleString()}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function DatePresetSelector({ value, onChange }) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="text-xs text-slate bg-transparent border border-slate/20 rounded-md px-2 py-1 outline-none"
    >
      {PRESET_OPTIONS.map((opt) => (
        <option key={opt.value} value={opt.value}>{opt.label}</option>
      ))}
    </select>
  );
}

function SectionSkeleton() {
  return (
    <div className="rounded-lg border border-slate/15 p-3">
      <h3 className="text-sm font-medium text-ink mb-3">Meta Conversion Funnel</h3>
      <div className="space-y-1.5">
        {[1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="h-8 rounded-md bg-slate/10 animate-pulse" />
        ))}
      </div>
    </div>
  );
}

function SectionError() {
  return (
    <div className="rounded-lg border border-slate/15 p-3">
      <h3 className="text-sm font-medium text-ink mb-3">Meta Conversion Funnel</h3>
      <p className="text-xs text-slate">Unable to load funnel data. Try again later.</p>
    </div>
  );
}
