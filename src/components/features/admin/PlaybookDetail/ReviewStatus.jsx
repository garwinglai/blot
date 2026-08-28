"use client";

// Each status phrases its own day count, so the pill reads as one sentence
// instead of repeating the label ("Overdue — 60 days overdue").
const STATUS_CONFIG = {
  overdue: {
    text: (d) => `Overdue by ${Math.abs(d)} days`,
    bg: "bg-apricot/10", color: "text-apricot-deep", border: "border-apricot/30",
  },
  "due-soon": {
    text: (d) => `Due in ${d} days`,
    bg: "bg-amber/10", color: "text-amber-deep", border: "border-amber/30",
  },
  current: {
    text: (d) => `Up to date for ${d} more days`,
    bg: "bg-sage/10", color: "text-sage-deep", border: "border-sage/30",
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
