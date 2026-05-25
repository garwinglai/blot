"use client";

import { useFieldSaver } from "../useFieldSaver";
import FieldShell from "./FieldShell";

const wordCount = (s) => (s || "").trim().split(/\s+/).filter(Boolean).length;

/**
 * One of the two primary_text variants (index 0 or 1). Patches the full
 * copy object preserving the other variant + headlines + descriptions.
 */
export default function PrimaryTextField({ planId, adIndex, creative, onSaved, index = 0 }) {
  const currentText = creative.copy?.primary_texts?.[index]?.text || "";

  const { value, onChange, saving, error } = useFieldSaver({
    planId, adIndex, rowKey: "copy",
    currentValue: buildCopyWithPrimaryText(creative.copy, index, currentText),
    onSaved,
  });

  const text = value?.primary_texts?.[index]?.text || "";
  const wc = wordCount(text);
  const inRange = wc >= 50 && wc <= 125;

  return (
    <FieldShell
      label={`Primary text ${index + 1}`}
      hint={`${wc} word${wc === 1 ? "" : "s"} · 50-125 recommended`}
      saving={saving}
      error={error}
    >
      <textarea
        value={text}
        onChange={(e) => onChange(buildCopyWithPrimaryText(creative.copy, index, e.target.value))}
        rows={5}
        className={`w-full text-[13px] px-3 py-2 rounded-md border resize-y focus:outline-none focus:ring-2 focus:ring-plum/30 ${
          text && !inRange ? "border-amber-400" : "border-slate/25"
        }`}
        placeholder="Body copy variant (50-125 words)"
      />
    </FieldShell>
  );
}

function buildCopyWithPrimaryText(existingCopy, index, newText) {
  const existing = Array.isArray(existingCopy?.primary_texts) ? [...existingCopy.primary_texts] : [];
  while (existing.length <= index) existing.push({ text: "", length: 0 });
  existing[index] = { text: newText, length: (newText || "").length };
  return {
    primary_texts: existing,
    headlines: existingCopy?.headlines || [],
    descriptions: existingCopy?.descriptions || [],
  };
}
