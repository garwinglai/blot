"use client";

import { SelectPopover } from "@/components/ui";

/**
 * Past reads, so an owner can come back to one instead of paying to re-run it.
 *
 * ⚠️ ONE CONTROL, NOT THREE TEXT FRAGMENTS. This was "Past analyses:" + a native select showing
 * "4 saved" + a floating "kept 30 days", sitting in a row with no hierarchy — three pieces of text
 * that looked like one broken sentence, and a chevron stranded from its words because a native
 * select sizes itself to its longest option. It read as a control that had gone wrong.
 *
 * Now it is a single button that says what it opens, using the same popover as the form's dropdowns
 * so the panel has one dropdown, not two kinds.
 *
 * ⚠️ THE RETENTION LINE MOVED INSIDE THE LIST. It is a promise about these rows, so it belongs where
 * the rows are — in the header it was competing with the control for the same glance, and it is not
 * something anyone needs to read before opening the list. It cannot be dropped: the list route
 * deletes rows past this age, and saying so is what makes that something the owner agreed to.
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
 * ⚠️ "11 HOURS AGO" SIX TIMES IN A ROW IDENTIFIES NOTHING. Re-running a page while working on it is
 * the normal way this feature gets used, so the list fills with same-day entries whose relative
 * times collapse into each other — and the owner cannot tell which of six identical rows is the one
 * they want. The clock time is what separates them.
 *
 * Relative FIRST, because that is what "how recent is this" is read from, and the exact time after
 * it for picking between neighbours. Beyond a week the date leads: nobody counts back nine days.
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
