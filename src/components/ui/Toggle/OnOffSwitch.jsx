"use client";

import Toggle from "./Toggle";

/**
 * A small switch with the word for where it is: the on/off control used across
 * the campaign surfaces — per ad, per ad set, and for the campaign itself.
 *
 * The word earns its place next to the switch because these sit in dense rows
 * and in a header beside other pills, where a lone toggle has nothing nearby to
 * say what "on" would even mean. It also gives the column something to sort by.
 *
 * One component rather than three copies so the campaign's own switch cannot
 * drift from the ones under it in size, spacing or wording — and so a change to
 * how big these are is one change, not four.
 *
 * Full-size rather than the compact variant: these are the controls that stop
 * money moving, they carry the word beside them, and a switch small enough to
 * be tidy in a dense row is small enough to be a poor target for the one action
 * on the row worth taking.
 */
export default function OnOffSwitch({ on, busy = false, disabled = false, onChange, label }) {
  return (
    <span className="inline-flex items-center gap-2">
      <Toggle checked={on} busy={busy} disabled={disabled} onChange={onChange} label={label} />
      <span className={`text-sm ${on ? "text-ink" : "text-slate"}`}>{on ? "On" : "Off"}</span>
    </span>
  );
}
