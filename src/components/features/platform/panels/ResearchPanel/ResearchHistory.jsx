"use client";

import { SelectPopover } from "@/components/ui";

/**
 * Past research, so an owner can come back to one instead of paying to re-run it.
 *
 * ⚠️ THE RETENTION LINE CANNOT BE DROPPED. The list route deletes rows past this
 * age, and saying so here is what makes that something the owner agreed to
 * rather than something that happened to them. It sits inside the list because
 * it is a promise about these rows — in the header it would compete with the
 * control for the same glance, and nobody needs to read it before opening.
 *
 * Same control and same reasoning as the landing panel's AuditHistory: one
 * dropdown style across the panels, not two.
 */
export default function ResearchHistory({ runs, activeId, onSelect, retentionDays }) {
  /**
   * ⚠️ ONE RUN IS ENOUGH TO SHOW THIS. It used to hide below two, on the reasoning
   * that a list of one is not a choice — true when the tab opened on that run
   * anyway. It no longer does: every open lands on the form, so hiding at one run
   * would make an owner's only piece of research unreachable the moment they
   * closed the panel.
   */
  if (!runs.length) return null;

  const options = runs.map((r) => ({
    key: r.id,
    label: r.subject,
    sublabel: sublabel(r),
  }));

  return (
    <SelectPopover
      compact
      value={activeId}
      onChange={onSelect}
      options={options}
      triggerLabel={`Past research (${runs.length})`}
      ariaLabel="Past research"
      footer={
        <p className="px-2.5 py-1.5 text-[11px] text-slate">
          Kept for {retentionDays} days, then deleted.
        </p>
      }
    />
  );
}

/** How big the set was, and when. Both are what separate two runs on one subject. */
function sublabel(run) {
  const size = run.brand_count
    ? `${run.brand_count} ${run.brand_count === 1 ? "rival" : "rivals"}`
    : null;
  return [size, when(run.created_at)].filter(Boolean).join(" · ");
}

/**
 * When the research was taken.
 *
 * ⚠️ THE CLOCK TIME IS NOT OPTIONAL, AND THIS LIST NEEDS IT MORE THAN THE AUDIT
 * ONE DOES. Re-running the same subject is the entire point of keeping research
 * — the second run is what makes the first one worth having — so a history of
 * same-day runs on one subject is the NORMAL case, not an edge one. Measured on
 * three seeded runs: two rows both read "Allbirds market · 2 rivals · just now"
 * and nothing on screen told them apart. Relative time answers "how recent",
 * the clock separates neighbours, and beyond a week the date leads because
 * nobody counts back nine days.
 */
function when(iso) {
  const ms = Date.now() - Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  const clock = new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const hours = ms / 3600000;
  if (hours < 1) return `just now, ${clock}`;
  if (hours < 24) return `${Math.round(hours)}h ago, ${clock}`;
  const days = Math.round(hours / 24);
  const date = new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  if (days <= 7) return `${days}d ago, ${date} ${clock}`;
  return `${date}, ${clock}`;
}
