"use client";

const STATUS_CONFIG = {
  overdue: { label: "Overdue", bg: "bg-red-50", text: "text-red-700", border: "border-red-200" },
  "due-soon": { label: "Due Soon", bg: "bg-amber-50", text: "text-amber-700", border: "border-amber-200" },
  current: { label: "Up to Date", bg: "bg-emerald-50", text: "text-emerald-700", border: "border-emerald-200" },
};

export default function ReviewStatus({ status, daysUntilReview }) {
  const config = STATUS_CONFIG[status] || STATUS_CONFIG.current;
  const daysText =
    status === "overdue"
      ? `${Math.abs(daysUntilReview)} days overdue`
      : `${daysUntilReview} days until review`;

  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${config.bg} ${config.text} ${config.border}`}>
      {config.label} — {daysText}
    </span>
  );
}
