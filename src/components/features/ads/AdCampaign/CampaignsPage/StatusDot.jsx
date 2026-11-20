"use client";

// Color carries the boundary: on-Meta states get distinct, saturated colors so
// pushed plans pop, and in-Blot drafts stay neutral gray.
// green = delivering, apricot = on Meta but paused, purple = pushed not yet live.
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

// The pill's fill, for the one place a campaign's status is the headline rather
// than a cell in a list. Tinted from the same tone as the dot, kept light enough
// that the label stays text-ink in both themes rather than needing a second
// colour per state that would have to pass contrast twice.
const PILL_FILL = {
  live: "bg-sage/20",
  idle: "bg-sage/12",
  in_meta_drafts: "bg-grape/15",
  pushed: "bg-grape/15",
  paused: "bg-apricot/25",
  archived: "bg-slate/10",
  deleted: "bg-slate/10",
  planning: "bg-slate/10",
  draft: "bg-slate/10",
  approved: "bg-slate/10",
  creatives_approved: "bg-slate/10",
  ready: "bg-slate/10",
};

/**
 * @param {"inline"|"pill"} variant
 * @param {string|null} detail — Meta's delivery word, after the status:
 *   "Live on Meta · Learning". Never replaces it, so "is this running" is always
 *   the first word read.
 *
 * `inline` is the list-cell form: a small dot and quiet text, sized to sit in a
 * table row without shouting over the campaign names beside it.
 *
 * `pill` is for the campaign's own page, where "is this spending my money right
 * now" is the first question. Same words and colour logic, with more weight.
 */
export default function StatusDot({ status, variant = "inline", detail = null }) {
  const key = (status || "").toLowerCase();
  const tone = TONES[key] || "bg-slate/30";
  const base = LABELS[key] || status || "Unknown";
  const label = detail ? `${base} · ${detail}` : base;

  if (variant === "pill") {
    return (
      <span
        className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 ${PILL_FILL[key] || "bg-slate/10"}`}
      >
        <span className={`w-2 h-2 shrink-0 rounded-full ${tone}`} aria-hidden />
        <span className="text-[13px] font-medium text-ink whitespace-nowrap">{label}</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-2" title={label}>
      <span className={`w-1.5 h-1.5 shrink-0 rounded-full ${tone}`} aria-hidden />
      <span className="text-xs text-slate whitespace-nowrap">{label}</span>
    </span>
  );
}
