"use client";

import { useState } from "react";
import RowShell from "./RowShell";

/**
 * Hook row — short copy line (first 3-5 seconds of the ad). Stored
 * separately from primary_text so Blot can A/B hooks without touching
 * the rest of the copy.
 */
export default function HookRow({ creative, locked, filled, onUpdate, onLockToggle }) {
  const [hook, setHook] = useState(creative?.hook || "");

  function commit() {
    if (hook === (creative?.hook || "")) return;
    onUpdate(hook);
  }

  return (
    <RowShell
      title="Hook"
      summary={null}
      filled={filled}
      locked={locked}
      onLockToggle={onLockToggle}
    >
      <textarea
        value={hook}
        onChange={(e) => setHook(e.target.value)}
        onBlur={commit}
        placeholder="The first thing the viewer sees — short, sharp, specific."
        rows={2}
        className="w-full text-[13px] bg-paper/60 border border-slate/15 rounded-md px-2 py-1.5 focus:border-plum focus:outline-none resize-none leading-snug"
      />
    </RowShell>
  );
}
