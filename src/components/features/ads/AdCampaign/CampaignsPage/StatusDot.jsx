"use client";

const TONES = {
  live: "bg-emerald-500",
  idle: "bg-slate/50",
  paused: "bg-apricot",
  archived: "bg-slate/40",
  draft: "bg-slate/30",
  approved: "bg-grape",
  ready: "bg-plum",
};

const LABELS = {
  live: "Live",
  idle: "Live but Idle",
  paused: "Paused",
  archived: "Archived",
  draft: "Draft",
  approved: "Approved",
  ready: "Ready to push",
};

export default function StatusDot({ status }) {
  const key = (status || "").toLowerCase();
  const tone = TONES[key] || "bg-slate/30";
  const label = LABELS[key] || status || "Unknown";

  return (
    <span className="inline-flex items-center gap-2" title={label}>
      <span className={`w-1.5 h-1.5 rounded-full ${tone}`} aria-hidden />
      <span className="text-xs text-slate">{label}</span>
    </span>
  );
}
