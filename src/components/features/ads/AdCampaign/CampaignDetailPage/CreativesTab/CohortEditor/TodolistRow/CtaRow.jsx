"use client";

import RowShell from "./RowShell";
import { CTA_LABELS } from "../../PlacementPreviews/ctaLabels";

/**
 * CTA row — dropdown of Meta's CTA enum values. Picks display labels from
 * shared CTA_LABELS map (keeps editor + placement previews in sync).
 */
const CTA_OPTIONS = Object.entries(CTA_LABELS).map(([value, label]) => ({ value, label }));

export default function CtaRow({ creative, locked, filled, onUpdate, onLockToggle }) {
  return (
    <RowShell
      title="CTA"
      summary={creative?.cta ? CTA_LABELS[creative.cta] || creative.cta : null}
      filled={filled}
      locked={locked}
      onLockToggle={onLockToggle}
    >
      <select
        value={creative?.cta || ""}
        onChange={(e) => onUpdate(e.target.value || null)}
        className="w-full text-[13px] bg-paper/60 border border-slate/15 rounded-md px-2 py-1.5 focus:border-plum focus:outline-none"
      >
        <option value="">— Select CTA —</option>
        {CTA_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </RowShell>
  );
}
