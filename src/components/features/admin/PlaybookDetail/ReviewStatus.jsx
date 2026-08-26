"use client";

// Each status phrases its own day count, so the pill reads as one sentence
// instead of repeating the label ("Overdue — 60 days overdue").
const STATUS_CONFIG = {
  overdue: {
    text: (d) => `Overdue by ${Math.abs(d)} days`,
    bg: "bg-red-50", color: "text-red-700", border: "border-red-200",
  },
  "due-soon": {
    text: (d) => `Due in ${d} days`,
    bg: "bg-amber-50", color: "text-amber-700", border: "border-amber-200",
  },
  current: {
    text: (d) => `Up to date for ${d} more days`,
    bg: "bg-emerald-50", color: "text-emerald-700", border: "border-emerald-200",
  },
};

export default function ReviewStatus({ status, daysUntilReview }) {
  const config = STATUS_CONFIG[status] || STATUS_CONFIG.current;

  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${config.bg} ${config.color} ${config.border}`}>
      {config.text(daysUntilReview)}
    </span>
  );
}
