"use client";

const COMPETITIVENESS_DISPLAY = {
  low: {
    label: "Lower cost",
    color: "bg-grape/20 text-plum",
    desc: "Ad costs in your industry are below average",
  },
  medium: {
    label: "Average",
    color: "bg-apricot/15 text-ink/70",
    desc: "Ad costs in your industry are about average",
  },
  high: {
    label: "Higher cost",
    color: "bg-plum/10 text-plum",
    desc: "Ad costs in your industry are above average",
  },
};

export default function IndustryHeader({ industryLabel, competitiveness, isPersonalized }) {
  const display = COMPETITIVENESS_DISPLAY[competitiveness] || COMPETITIVENESS_DISPLAY.medium;

  return (
    <div className="flex items-start justify-between gap-4 mb-2">
      <div>
        <h3 className="text-lg font-medium text-ink">{industryLabel}</h3>
        {!isPersonalized && (
          <p className="text-xs text-slate/60 mt-1">
            Based on industry-wide data, not your account.
          </p>
        )}
      </div>
      <span className={`shrink-0 px-3 py-1 rounded-full text-xs font-medium ${display.color}`}>
        {display.label}
      </span>
    </div>
  );
}
