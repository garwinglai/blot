"use client";

import { useFieldSaver } from "../useFieldSaver";
import { useFieldLock } from "../adFormSource";
import { AD_FIELDS } from "@/lib/ads/meta/liveEditability";
import { useRegenPulse } from "../useRegenPulse";
import { META_LIMITS } from "@/lib/ai/agents/blot/creativePhase/generation/metaLimits";
import FieldShell from "./FieldShell";
import CharCounter from "./CharCounter";
import { withCopyAt } from "@/lib/ads/cohortDraft/copyFields";

/**
 * ⚠️ Description ships alone on purpose, no variant list here. It doesn't
 * render on Stories, Reels or most feed placements, so a second one buys close
 * to no impressions. Still routes through withCopyAt so editing it can't
 * flatten the headline and body wordings alongside it.
 */

export default function DescriptionField({ planId, adIndex, creative, onSaved, onPreviewChange }) {
  const lock = useFieldLock(AD_FIELDS.DESCRIPTION);
  const { value, onChange, commit, saving, error } = useFieldSaver({
    planId, adIndex, rowKey: "copy",
    currentValue: creative.copy,
    onSaved,
    onLocalChange: (v) => onPreviewChange?.("description", v?.descriptions?.[0]?.text || ""),
  });

  const copy = value || creative.copy;
  const text = copy?.descriptions?.[0]?.text || "";
  const { isPulsing, isPending } = useRegenPulse(adIndex, "description", text);

  return (
    <FieldShell
      label="Description (optional)"
      hint={<CharCounter field="description" text={text} />}
      saving={saving}
      updating={isPending}
      error={error}
      lock={lock}
    >
      <input
        type="text"
        value={text}
        onChange={(e) => onChange(withCopyAt(copy, "description", 0, e.target.value))}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
        disabled={isPending}
        maxLength={META_LIMITS.description.api_max}
        className={`w-full text-[12px] px-3 py-2 rounded-md border border-slate/25 bg-card text-ink focus:outline-none focus:ring-2 focus:ring-plum/30 disabled:bg-slate/5 disabled:text-ink/70 ${isPulsing ? "animate-blot-field-pulse" : ""} ${isPending ? "opacity-50" : ""}`}
        placeholder="Small text under the headline (Meta sometimes hides this)"
      />
    </FieldShell>
  );
}

