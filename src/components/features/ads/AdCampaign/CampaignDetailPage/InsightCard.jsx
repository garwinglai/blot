"use client";

export default function InsightCard({ label, value, subtext, highlight }) {
  return (
    <div className="p-4 rounded-lg border border-slate/20 bg-paper">
      <p className="text-xs text-slate mb-1">{label}</p>
      <p className={`text-2xl font-medium ${highlight ? "text-plum" : "text-ink"}`}>
        {value}
      </p>
      {subtext && <p className="text-xs text-slate/70 mt-1">{subtext}</p>}
    </div>
  );
}
