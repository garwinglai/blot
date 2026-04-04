"use client";

export default function MetricHighlight({ label, value, className = "", ...rest }) {
  return (
    <div className={`bg-slate/5 rounded-xl px-4 py-3 ${className}`} {...rest}>
      <p className="text-xs text-ink/60 uppercase tracking-wide">{label}</p>
      <p className="text-xl font-semibold text-ink">{value}</p>
    </div>
  );
}
