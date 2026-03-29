"use client";

const SIGNAL_CONFIG = [
  { key: "break_even", label: "Break-even" },
  { key: "benchmark", label: "Benchmark" },
  { key: "trajectory", label: "Trajectory" },
  { key: "funnel", label: "Funnel Health" },
  { key: "segment", label: "Segments" },
  { key: "creative", label: "Creative" },
];

const STATUS_COLORS = {
  good: "bg-emerald-500",
  above: "bg-emerald-500",
  improving: "bg-emerald-500",
  watch: "bg-amber-500",
  near: "bg-amber-500",
  flat: "bg-amber-500",
  warning: "bg-red-500",
  below: "bg-red-500",
  declining: "bg-red-500",
  critical: "bg-red-600",
  insufficient_data: "bg-slate/20",
};

function getBarWidth(signal) {
  if (!signal) return 0;
  if (signal.percentile != null) return Math.min(signal.percentile, 100);
  if (signal.ratio != null) return Math.min((signal.ratio / 3) * 100, 100);
  const status = signal.status || "";
  if (["good", "above", "improving"].includes(status)) return 80;
  if (["watch", "near", "flat"].includes(status)) return 50;
  if (["warning", "below", "declining", "critical"].includes(status)) return 25;
  return 0;
}

function getStatusLabel(signal) {
  if (!signal) return "—";
  if (signal.summary) return signal.summary;
  return signal.status?.replace(/_/g, " ") || "—";
}

export default function HealthScoreBars({ health }) {
  if (!health?.signals) return null;

  return (
    <section>
      <h2 className="text-lg font-medium text-ink mb-4">Health Signals</h2>
      <div className="space-y-3">
        {SIGNAL_CONFIG.map(({ key, label }) => {
          const signal = health.signals[key];
          const status = signal?.status || "insufficient_data";
          const barColor = STATUS_COLORS[status] || "bg-slate/20";
          const width = getBarWidth(signal);

          return (
            <div key={key}>
              <div className="flex items-center justify-between mb-1">
                <span className="text-sm font-medium text-ink">{label}</span>
                <span className="text-xs text-slate/60 capitalize">{getStatusLabel(signal)}</span>
              </div>
              <div className="h-2 bg-slate/10 rounded-full overflow-hidden">
                <div className={`h-full rounded-full transition-all ${barColor}`} style={{ width: `${width}%` }} />
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
