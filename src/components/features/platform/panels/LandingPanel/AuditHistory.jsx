"use client";

import { SelectPopover } from "@/components/ui";

/**
 * Past reads, so an owner can come back to one instead of paying to re-run it. Uses the same
 * popover as the form's dropdowns.
 *
 * ⚠️ The retention footer cannot be dropped. The list route deletes rows past this age, and saying
 * so is what makes that something the owner agreed to.
 */
export default function AuditHistory({ audits, activeId, onSelect, retentionDays }) {
  if (!audits.length) return null;

  const options = audits.map((a) => ({
    key: a.id,
    label: displayUrl(a.url),
    sublabel: when(a.created_at),
  }));

  return (
    <SelectPopover
      compact
      value={activeId}
      onChange={onSelect}
      options={options}
      triggerLabel={`Past analyses (${audits.length})`}
      ariaLabel="Past analyses"
      footer={
        <p className="px-2.5 py-1.5 text-[11px] text-slate">Kept for {retentionDays} days, then deleted.</p>
      }
    />
  );
}

/** The address as someone would say it: no scheme, no www, no trailing slash. */
function displayUrl(url) {
  try {
    const u = new URL(url);
    return `${u.host.replace(/^www\./, "")}${u.pathname.replace(/\/$/, "")}`;
  } catch {
    return url;
  }
}

/**
 * When the read was taken.
 *
 * Relative time first, then the clock time, because owners re-run a page many times a day and
 * relative times alone collapse into identical rows. Beyond a week the date leads.
 */
function when(iso) {
  const ms = Date.now() - Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  const clock = new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const hours = ms / 3600000;
  if (hours < 1) return `Just now, ${clock}`;
  if (hours < 24) return `${Math.round(hours)}h ago, ${clock}`;
  const days = Math.round(hours / 24);
  const date = new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  if (days <= 7) return `${days}d ago, ${date} ${clock}`;
  return `${date}, ${clock}`;
}
