"use client";

const HEALTH_CONFIG = {
  healthy:  { dot: "bg-emerald-500", text: "text-emerald-600", label: "Healthy" },
  watch:    { dot: "bg-amber-500",   text: "text-amber-600",   label: "Watch" },
  warning:  { dot: "bg-red-500",     text: "text-red-500",     label: "Warning" },
  critical: { dot: "bg-red-600",     text: "text-red-600",     label: "Critical" },
  unknown:  { dot: "bg-slate/40",    text: "text-slate/60",    label: "Learning" },
};

export default function HealthBadge({ compositeHealth, className = "" }) {
  const config = HEALTH_CONFIG[compositeHealth] || HEALTH_CONFIG.unknown;

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${config.text} ${className}`}>
      <span className={`w-2 h-2 rounded-full shrink-0 ${config.dot}`} />
      {config.label}
    </span>
  );
}
