"use client";

import AngleRow from "./TodolistRow/AngleRow";
import HookRow from "./TodolistRow/HookRow";
import AssetRow from "./TodolistRow/AssetRow";
import CtaRow from "./TodolistRow/CtaRow";
import CopyRow from "./TodolistRow/CopyRow";
import { isRowFilled } from "@/lib/ads/cohortDraft/cohortDraftShape";

/**
 * Center column: 5 todolist rows per ad — angle, hook, asset, cta, copy.
 *
 * Each row receives:
 *   - the creative's current value for its row
 *   - locked: boolean (read-only when locked)
 *   - filled: boolean (drives checkmark + label color)
 *   - onUpdate, onLockToggle handlers
 */
export default function TodolistColumn({
  creative,
  adIndex,
  isLocked,
  onRowUpdate,
  onRowLockToggle,
}) {
  if (!creative) {
    return (
      <section className="p-6 border-r border-slate/15">
        <p className="text-[13px] text-slate/60">Pick an ad on the left to start editing.</p>
      </section>
    );
  }

  const rowProps = (rowKey, Component) => ({
    creative,
    adIndex,
    rowKey,
    locked: isLocked(adIndex, rowKey),
    filled: isRowFilled(creative, rowKey),
    onUpdate: (value) => onRowUpdate(adIndex, rowKey, value),
    onLockToggle: () => onRowLockToggle(adIndex, rowKey),
    Component,
  });

  const rows = [
    rowProps("angle", AngleRow),
    rowProps("hook", HookRow),
    rowProps("asset", AssetRow),
    rowProps("cta", CtaRow),
    rowProps("copy", CopyRow),
  ];

  return (
    <section className="border-r border-slate/15 overflow-y-auto">
      <header className="px-6 py-3 border-b border-slate/10 sticky top-0 bg-paper z-10">
        <p className="text-[10px] text-slate/60 uppercase tracking-wide font-semibold">
          Ad {creative.ad_index + 1}
        </p>
        <p className="text-[14px] font-semibold text-ink mt-0.5">
          {creative.angle?.label || "Untitled angle"}
        </p>
      </header>
      <div className="divide-y divide-slate/10">
        {rows.map(({ Component, ...props }) => (
          <Component key={props.rowKey} {...props} />
        ))}
      </div>
    </section>
  );
}
