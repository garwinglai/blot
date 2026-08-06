"use client";

import { useFieldSaver } from "../useFieldSaver";
import { useRegenPulse } from "../useRegenPulse";
import { META_LIMITS } from "@/lib/ai/agents/blot/creativePhase/generation/metaLimits";
import FieldShell from "./FieldShell";
import CharCounter from "./CharCounter";

/**
 * Headline lives inside copy.headlines[0]. Saving a single string here
 * patches the whole copy object so the API's mergeCopy replaces headlines[].
 *
 * Char counter targets Meta's display threshold (40 chars on mobile feed).
 * Past 40 chars, Meta truncates with "…" — wasted copy. Over the API max
 * (255 chars) the ad gets rejected entirely.
 */
export default function HeadlineField({ planId, adIndex, creative, onSaved, onPreviewChange }) {
  const currentText = creative.copy?.headlines?.[0]?.text || "";

  const { value, onChange, saving, error } = useFieldSaver({
    planId, adIndex, rowKey: "copy",
    currentValue: buildCopyWithHeadline(creative.copy, currentText),
    onSaved,
    onLocalChange: (v) => onPreviewChange?.("headline", v?.headlines?.[0]?.text || ""),
  });

  const text = value?.headlines?.[0]?.text || "";
  const { isPulsing, isPending } = useRegenPulse(adIndex, "headline", text);

  return (
    <FieldShell
      label="Headline"
      hint={<CharCounter field="headline" text={text} />}
      required
      saving={saving}
      updating={isPending}
      error={error}
    >
      <input
        type="text"
        value={text}
        onChange={(e) => onChange(buildCopyWithHeadline(creative.copy, e.target.value))}
        disabled={isPending}
        maxLength={META_LIMITS.headline.api_max}
        className={`w-full text-[12px] px-3 py-2 rounded-md border border-slate/25 bg-card text-ink focus:outline-none focus:ring-2 focus:ring-plum/30 ${isPulsing ? "animate-blot-field-pulse" : ""} ${isPending ? "opacity-50" : ""}`}
        placeholder="Bold one-liner shown below the image"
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
