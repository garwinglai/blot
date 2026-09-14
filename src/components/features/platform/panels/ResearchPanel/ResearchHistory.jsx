"use client";

import { SelectPopover } from "@/components/ui";

/**
 * Past research, so an owner can come back to one instead of paying to re-run it.
 *
 * ⚠️ The retention footer cannot be dropped. The list route deletes rows past this
 * age, and saying so is what makes that something the owner agreed to.
 *
 * Same control as the landing panel's AuditHistory: one dropdown style across
 * the panels, not two.
 */
export default function ResearchHistory({ runs, activeId, onSelect, retentionDays }) {
  // ⚠️ One run is enough to show this. Every open lands on the form, so hiding a
  // single run would make it unreachable.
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
 * The clock time is not optional. Same-day runs on one subject are the normal
 * case, and relative time alone cannot tell them apart. Beyond a week the date
 * leads.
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
