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
 * The word can be dropped (`showWord={false}`) for the one switch that has
 * something else saying it: the campaign's own, which sits in the header
 * directly beside a status pill reading "Live on Meta". In a dense row the word
 * earns its place; next to a pill that already says it, it is the same fact
 * twice, 8px apart.
 *
 * ⚠️ DON'T REPLACE THE WORD WITH A LONGER ONE. The Ad Sets and Ads tables pin
 * this switch in a fixed-width first column measured for "Off" at text-sm — see
 * STICKY_SWITCH_COL in shared/tableSticky.js. A wider word pushes that column
 * past its own offset and slides the pinned name column underneath.
 *
 * Full-size rather than the compact variant: these are the controls that stop
 * money moving, they carry the word beside them, and a switch small enough to
 * be tidy in a dense row is small enough to be a poor target for the one action
 * on the row worth taking.
 */
export default function OnOffSwitch({ on, busy = false, disabled = false, onChange, label, showWord = true }) {
  return (
    <span className="inline-flex items-center gap-2">
      <Toggle checked={on} busy={busy} disabled={disabled} onChange={onChange} label={label} />
      {showWord && <span className={`text-sm ${on ? "text-ink" : "text-slate"}`}>{on ? "On" : "Off"}</span>}
    </span>
  );
}
