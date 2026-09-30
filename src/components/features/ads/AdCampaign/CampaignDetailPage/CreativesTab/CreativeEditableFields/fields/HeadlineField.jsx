"use client";

import { useFieldSaver } from "../useFieldSaver";
import { useFieldLock, useAdFormSource } from "../adFormSource";
import { AD_FIELDS } from "@/lib/ads/meta/liveEditability";
import { useRegenPulse } from "../useRegenPulse";
import { META_LIMITS } from "@/lib/ai/agents/blot/creativePhase/generation/metaLimits";
import FieldShell from "./FieldShell";
import CharCounter from "./CharCounter";
import CopyVariants from "./CopyVariants";
import { withCopyAt } from "@/lib/ads/cohortDraft/copyFields";

/**
 * The lead headline (copy.headlines[0]) plus the other wordings Meta rotates
 * between (headlines[1..], up to five).
 *
 * ⚠️ Always write through withCopyAt, never rebuild the headlines array from
 * this field's own string. The API's mergeCopy replaces the sub-array rather
 * than merging into it, so rebuilding it here would delete any alternates.
 *
 * Char counter targets Meta's display threshold (40 chars on mobile feed).
 * Past 40 chars, Meta truncates with "…" — wasted copy. Over the API max
 * (255 chars) the ad gets rejected entirely.
 */
export default function HeadlineField({ planId, adIndex, creative, needed = false, onSaved, onPreviewChange }) {
  const lock = useFieldLock(AD_FIELDS.HEADLINE);
  const { live } = useAdFormSource();
  const { value, onChange, commit, saving, error } = useFieldSaver({
    planId, adIndex, rowKey: "copy",
    currentValue: creative.copy,
    onSaved,
    onLocalChange: (v) => onPreviewChange?.("headline", v?.headlines?.[0]?.text || ""),
  });

  const copy = value || creative.copy;
  const text = copy?.headlines?.[0]?.text || "";
  const { isPulsing, isPending } = useRegenPulse(adIndex, "headline", text);

  return (
    <div>
      <FieldShell
        needed={needed}
        label="Headline"
        hint={<CharCounter field="headline" text={text} />}
        required
        saving={saving}
        updating={isPending}
        error={error}
        lock={lock}
      >
        <input
          type="text"
          value={text}
          onChange={(e) => onChange(withCopyAt(copy, "headline", 0, e.target.value))}
          onBlur={commit}
          onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
          disabled={isPending}
          maxLength={META_LIMITS.headline.api_max}
          className={`w-full text-[12px] px-3 py-2 rounded-md border border-slate/25 bg-card text-ink focus:outline-none focus:ring-2 focus:ring-plum/30 disabled:bg-slate/5 disabled:text-ink/70 ${isPulsing ? "animate-blot-field-pulse" : ""} ${isPending ? "opacity-50" : ""}`}
          placeholder="Bold one-liner shown below the image"
        />
      </FieldShell>
      {!live && <CopyVariants field="headline" copy={copy} onChange={onChange} disabled={isPending} />}
    </div>
  );
}
