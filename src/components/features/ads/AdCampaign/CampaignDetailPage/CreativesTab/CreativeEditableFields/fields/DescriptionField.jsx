"use client";

import { useFieldSaver } from "../useFieldSaver";
import { useRegenPulse } from "../useRegenPulse";
import { META_LIMITS } from "@/lib/ai/agents/blot/creativePhase/generation/metaLimits";
import FieldShell from "./FieldShell";
import CharCounter from "./CharCounter";

export default function DescriptionField({ planId, adIndex, creative, onSaved, onPreviewChange }) {
  const currentText = creative.copy?.descriptions?.[0]?.text || "";

  const { value, onChange, saving, error } = useFieldSaver({
    planId, adIndex, rowKey: "copy",
    currentValue: buildCopyWithDescription(creative.copy, currentText),
    onSaved,
    onLocalChange: (v) => onPreviewChange?.("description", v?.descriptions?.[0]?.text || ""),
  });

  const text = value?.descriptions?.[0]?.text || "";
  const { isPulsing, isPending } = useRegenPulse(adIndex, "description", text);

  return (
    <FieldShell
      label="Description (optional)"
      hint={<CharCounter field="description" text={text} />}
      saving={saving}
      updating={isPending}
      error={error}
    >
      <input
        type="text"
        value={text}
        onChange={(e) => onChange(buildCopyWithDescription(creative.copy, e.target.value))}
        disabled={isPending}
        maxLength={META_LIMITS.description.api_max}
        className={`w-full text-[12px] px-3 py-2 rounded-md border border-slate/25 bg-card text-ink focus:outline-none focus:ring-2 focus:ring-plum/30 ${isPulsing ? "animate-blot-field-pulse" : ""} ${isPending ? "opacity-50" : ""}`}
        placeholder="Small text under the headline (Meta sometimes hides this)"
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
