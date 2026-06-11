"use client";

import { useLayoutEffect, useRef } from "react";
import { useFieldSaver } from "../useFieldSaver";
import { useRegenPulse } from "../useRegenPulse";
import { META_LIMITS } from "@/lib/ai/agents/blot/creativePhase/generation/metaLimits";
import FieldShell from "./FieldShell";
import CharCounter from "./CharCounter";

/**
 * The ad's primary text (Meta bodies[0]). Patches the full copy object
 * preserving headlines + descriptions.
 *
 * The textarea auto-grows to fit all of its content — there's no scroll
 * inside the field, so the user can always see every line they've typed.
 */
export default function PrimaryTextField({ planId, adIndex, creative, onSaved, onPreviewChange }) {
  const currentText = creative.copy?.primary_texts?.[0]?.text || "";

  const { value, onChange, saving, error } = useFieldSaver({
    planId, adIndex, rowKey: "copy",
    currentValue: buildCopyWithPrimaryText(creative.copy, currentText),
    onSaved,
    onLocalChange: (v) => onPreviewChange?.("primary_text", v?.primary_texts?.[0]?.text || ""),
  });

  const text = value?.primary_texts?.[0]?.text || "";
  const isPulsing = useRegenPulse(adIndex, "primary_text", text);

  const textareaRef = useRef(null);
  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [text]);

  return (
    <FieldShell
      label="Primary text"
      hint={<CharCounter field="primary_text" text={text} />}
      required
      saving={saving}
      error={error}
    >
      <textarea
        ref={textareaRef}
        value={text}
        onChange={(e) => onChange(buildCopyWithPrimaryText(creative.copy, e.target.value))}
        maxLength={META_LIMITS.primary_text.api_max}
        rows={1}
        className={`w-full text-[12px] px-3 py-2 rounded-md border border-slate/25 bg-card text-ink resize-none overflow-hidden focus:outline-none focus:ring-2 focus:ring-plum/30 ${isPulsing ? "animate-blot-field-pulse" : ""}`}
        placeholder="Main caption shown above the image"
      />
    </FieldShell>
  );
}

function buildCopyWithPrimaryText(existingCopy, newText) {
  return {
    primary_texts: newText ? [{ text: newText, length: newText.length }] : [],
    headlines: existingCopy?.headlines || [],
    descriptions: existingCopy?.descriptions || [],
  };
}
