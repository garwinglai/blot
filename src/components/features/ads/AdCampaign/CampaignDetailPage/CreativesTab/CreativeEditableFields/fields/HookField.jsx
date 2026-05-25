"use client";

import { useFieldSaver } from "../useFieldSaver";
import FieldShell from "./FieldShell";

const wordCount = (s) => (s || "").trim().split(/\s+/).filter(Boolean).length;

export default function HookField({ planId, adIndex, creative, onSaved }) {
  const { value, onChange, saving, error } = useFieldSaver({
    planId, adIndex, rowKey: "hook",
    currentValue: creative.hook || "",
    onSaved,
  });
  const wc = wordCount(value);
  const inRange = wc >= 6 && wc <= 12;

  return (
    <FieldShell
      label="Hook"
      hint={`${wc} word${wc === 1 ? "" : "s"} · 6-12 recommended`}
      saving={saving}
      error={error}
    >
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={2}
        className={`w-full text-[13px] px-3 py-2 rounded-md border resize-none focus:outline-none focus:ring-2 focus:ring-plum/30 ${
          value && !inRange ? "border-amber-400" : "border-slate/25"
        }`}
        placeholder="Scroll-stopping opener (6-12 words)"
      />
    </FieldShell>
  );
}
