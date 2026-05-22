"use client";

import { useState } from "react";
import RowShell from "./RowShell";

/**
 * Angle row — free-text label, optional framework + awareness_level.
 * The chat does most angle proposing; manual editing here lets the user
 * override the label or correct framework drift.
 */
export default function AngleRow({ creative, locked, filled, onUpdate, onLockToggle }) {
  const angle = creative?.angle || {};
  const [label, setLabel] = useState(angle.label || "");

  function commit() {
    if (label === (angle.label || "")) return;
    onUpdate({ ...angle, label });
  }

  return (
    <RowShell
      title="Angle"
      summary={angle.framework ? `${angle.framework}` : null}
      filled={filled}
      locked={locked}
      onLockToggle={onLockToggle}
    >
      <input
        type="text"
        value={label}
        onChange={(e) => setLabel(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
        }}
        placeholder="e.g. Problem-aware skincare hook"
        className="w-full text-[13px] bg-paper/60 border border-slate/15 rounded-md px-2 py-1.5 focus:border-plum focus:outline-none"
      />
    </RowShell>
  );
}
