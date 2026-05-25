"use client";

import { useFieldSaver } from "../useFieldSaver";
import FieldShell from "./FieldShell";

const wordCount = (s) => (s || "").trim().split(/\s+/).filter(Boolean).length;

export default function DescriptionField({ planId, adIndex, creative, onSaved }) {
  const currentText = creative.copy?.descriptions?.[0]?.text || "";

  const { value, onChange, saving, error } = useFieldSaver({
    planId, adIndex, rowKey: "copy",
    currentValue: buildCopyWithDescription(creative.copy, currentText),
    onSaved,
  });

  const text = value?.descriptions?.[0]?.text || "";
  const wc = wordCount(text);
  const inRange = wc <= 4;

  return (
    <FieldShell
      label="Description (optional)"
      hint={`${wc} word${wc === 1 ? "" : "s"} · ≤4 recommended · Meta sometimes hides this`}
      saving={saving}
      error={error}
    >
      <input
        type="text"
        value={text}
        onChange={(e) => onChange(buildCopyWithDescription(creative.copy, e.target.value))}
        className={`w-full text-[13px] px-3 py-2 rounded-md border focus:outline-none focus:ring-2 focus:ring-plum/30 ${
          text && !inRange ? "border-amber-400" : "border-slate/25"
        }`}
        placeholder="Short tagline (optional)"
      />
    </FieldShell>
  );
}

function buildCopyWithDescription(existingCopy, descText) {
  const trimmed = (descText || "").trim();
  return {
    primary_texts: existingCopy?.primary_texts || [],
    headlines: existingCopy?.headlines || [],
    descriptions: trimmed ? [{ text: descText, length: descText.length }] : [],
  };
}
