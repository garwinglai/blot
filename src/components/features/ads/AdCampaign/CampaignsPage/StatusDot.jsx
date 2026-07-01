"use client";

// Color carries the boundary: ON-META states get distinct, saturated colors so
// pushed plans pop; IN-BLOT drafts stay neutral gray. This clears the old
// planning/paused collision (both were apricot) and gives each color a meaning:
// green = delivering, amber = on Meta but paused, purple = pushed not yet live.
const TONES = {
  // On Meta
  live: "bg-sage", // delivering
  idle: "bg-sage/50", // on Meta, live but spending nothing
  in_meta_drafts: "bg-grape", // pushed, never went live
  pushed: "bg-grape",
  paused: "bg-apricot", // on Meta, not delivering
  archived: "bg-slate/40",
  deleted: "bg-slate/30",
  // In Blot (pre-push) — neutral gray
  planning: "bg-slate/40",
  draft: "bg-slate/30",
  approved: "bg-slate/40",
  creatives_approved: "bg-slate/40",
  ready: "bg-slate/40",
};

// Pushed states name Meta in the label, so "Paused on Meta" reads at a glance as
// "live infrastructure exists, just not delivering" — not another Blot draft.
const LABELS = {
  live: "Live on Meta",
  in_meta_drafts: "In Meta drafts",
  pushed: "In Meta drafts",
  idle: "Idle on Meta",
  paused: "Paused on Meta",
  archived: "Archived on Meta",
  deleted: "Deleted on Meta",
  planning: "Planning",
  draft: "Draft",
  approved: "Approved",
  creatives_approved: "Creatives ready",
  ready: "Ready to push",
};

export default function StatusDot({ status }) {
  const key = (status || "").toLowerCase();
  const tone = TONES[key] || "bg-slate/30";
  const label = LABELS[key] || status || "Unknown";

  return (
    <span className="inline-flex items-center gap-2" title={label}>
      <span className={`w-1.5 h-1.5 shrink-0 rounded-full ${tone}`} aria-hidden />
      <span className="text-xs text-slate whitespace-nowrap">{label}</span>
    </span>
  );
}
