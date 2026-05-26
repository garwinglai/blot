"use client";

import { useLayoutEffect, useRef } from "react";
import { useFieldSaver } from "../useFieldSaver";
import { useRegenPulse } from "../useRegenPulse";
import FieldShell from "./FieldShell";
import CharCounter from "./CharCounter";

/**
 * One of the two primary_text variants (index 0 or 1). Patches the full
 * copy object preserving the other variant + headlines + descriptions.
 *
 * Char counter uses different META_LIMITS buckets for each slot:
 *   index 0 → primary_text (display 125, api 2200) — long body
 *   index 1 → primary_text_short (display 80, api 125) — caption
 * The shorter cap on index 1 reflects what bodies[1] actually does in
 * Meta — give DCO a punchy caption to A/B against the long body, not
 * a second long body.
 *
 * The textarea auto-grows to fit all of its content — there's no scroll
 * inside the field, so the user can always see every line they've typed.
 */
export default function PrimaryTextField({ planId, adIndex, creative, onSaved, onPreviewChange, index = 0 }) {
  const currentText = creative.copy?.primary_texts?.[index]?.text || "";

  const { value, onChange, saving, error } = useFieldSaver({
    planId, adIndex, rowKey: "copy",
    currentValue: buildCopyWithPrimaryText(creative.copy, index, currentText),
    onSaved,
    // Only index 0 drives the preview — Meta renders the first primary text
    // variant in the placement. Index 1 still saves silently for the test.
    onLocalChange: index === 0
      ? (v) => onPreviewChange?.("primary_text", v?.primary_texts?.[0]?.text || "")
      : undefined,
  });

  const text = value?.primary_texts?.[index]?.text || "";
  // Only variant 1 wires up the regen pulse — apply_field_revision only
  // touches primary_texts[0] (what Meta actually shows as the caption).
  const isPulsing = useRegenPulse(adIndex, index === 0 ? "primary_text" : null, text);

  const textareaRef = useRef(null);
  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [text]);

  const counterField = index === 0 ? "primary_text" : "primary_text_short";

  return (
    <FieldShell
      label={`Primary text ${index + 1}`}
      hint={<CharCounter field={counterField} text={text} />}
      required={index === 0}
      saving={saving}
      error={error}
    >
      <textarea
        ref={textareaRef}
        value={text}
        onChange={(e) => onChange(buildCopyWithPrimaryText(creative.copy, index, e.target.value))}
        rows={1}
        className={`w-full text-[12px] px-3 py-2 rounded-md border border-slate/25 resize-none overflow-hidden focus:outline-none focus:ring-2 focus:ring-plum/30 ${isPulsing ? "animate-blot-field-pulse" : ""}`}
        placeholder={index === 0 ? "Main caption shown above the image" : "Short A/B caption (optional)"}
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
