"use client";

import { useFieldSaver } from "../useFieldSaver";
import FieldShell from "./FieldShell";

const wordCount = (s) => (s || "").trim().split(/\s+/).filter(Boolean).length;

/**
 * Headline lives inside copy.headlines[0]. Saving a single string here
 * patches the whole copy object so the API's mergeCopy replaces headlines[].
 */
export default function HeadlineField({ planId, adIndex, creative, onSaved }) {
  const currentText = creative.copy?.headlines?.[0]?.text || "";

  const { value, onChange, saving, error } = useFieldSaver({
    planId, adIndex, rowKey: "copy",
    currentValue: buildCopyWithHeadline(creative.copy, currentText),
    onSaved,
  });

  const text = value?.headlines?.[0]?.text || "";
  const wc = wordCount(text);
  const inRange = wc <= 8;

  return (
    <FieldShell
      label="Headline"
      hint={`${wc} word${wc === 1 ? "" : "s"} · ≤8 recommended`}
      saving={saving}
      error={error}
    >
      <input
        type="text"
        value={text}
        onChange={(e) => onChange(buildCopyWithHeadline(creative.copy, e.target.value))}
        className={`w-full text-[13px] px-3 py-2 rounded-md border focus:outline-none focus:ring-2 focus:ring-plum/30 ${
          text && !inRange ? "border-amber-400" : "border-slate/25"
        }`}
        placeholder="Benefit-led, ≤8 words"
      />
    </FieldShell>
  );
}

function buildCopyWithHeadline(existingCopy, headlineText) {
  const trimmed = (headlineText || "").trim();
  return {
    primary_texts: existingCopy?.primary_texts || [],
    headlines: trimmed ? [{ text: headlineText, length: headlineText.length }] : [],
    descriptions: existingCopy?.descriptions || [],
  };
}
