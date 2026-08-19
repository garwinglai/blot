"use client";

import { XMarkIcon, PlusIcon } from "@heroicons/react/24/outline";
import { META_LIMITS } from "@/lib/ai/agents/blot/creativePhase/generation/metaLimits";
import { META_TEXT_MAX } from "@/lib/ads/creative/copyVariants";
import { copyAlternates, withCopyAt, withoutCopyAt, withNewCopyVariant } from "@/lib/ads/cohortDraft/copyFields";
import CharCounter from "./CharCounter";

/**
 * Other ways to say the same thing, under the field they belong to.
 *
 * ⚠️ ONLY THE TOP ONE SHIPS TODAY, and the copy here has to say so. Meta treats
 * an ad carrying several primary texts or headlines as a Dynamic Creative ad,
 * which needs a Dynamic Creative ad set — and such an ad set holds exactly ONE
 * ad. Blot runs one ad per angle inside one ad set, so switching it on would
 * split every campaign into an ad set per angle. A first launch failed on this
 * before the constraint was understood, and telling the owner "all of them run"
 * while shipping one would be the same lie in the interface.
 *
 * So they are alternatives to pick from, not a rotation. Drag the one that
 * should run into the top box.
 *
 * Quiet by construction: the lead field keeps its full weight and these sit
 * under it as a small indented stack.
 */
export default function CopyVariants({ field, copy, onChange, disabled }) {
  const alternates = copyAlternates(copy, field);
  const atCap = alternates.length + 1 >= META_TEXT_MAX;
  const multiline = field === "primary_text";
  const Input = multiline ? "textarea" : "input";

  return (
    <div className="mt-1.5 pl-3 border-l border-slate/15 flex flex-col gap-2">
      {alternates.length > 0 && (
        <p className="text-[11px] text-slate/55 leading-snug">
          Other ways to say it. The box above is what runs, so swap one in if you prefer it.
        </p>
      )}

      {/*
        Counter and remove sit ABOVE the box, right-aligned, exactly where
        FieldShell puts them on the lead field. Inline beside the input read as
        the same idea but cost the box a third of its width, and a 240-character
        body in a half-width field cannot be read, which is the one thing this
        list exists to let the owner do.
      */}
      {alternates.map((text, i) => {
        const index = i + 1;
        return (
          <div key={index} className="flex flex-col gap-1">
            <div className="flex items-center justify-end gap-1.5 text-[11px]">
              <CharCounter field={field} text={text} />
              <button
                type="button"
                onClick={() => onChange(withoutCopyAt(copy, field, index))}
                disabled={disabled}
                aria-label={`Remove wording ${index}`}
                className="p-0.5 rounded text-slate/45 hover:text-ink hover:bg-slate/10 transition-colors disabled:opacity-40"
              >
                <XMarkIcon className="w-3.5 h-3.5" />
              </button>
            </div>
            <Input
              type={multiline ? undefined : "text"}
              rows={multiline ? 3 : undefined}
              value={text}
              onChange={(e) => onChange(withCopyAt(copy, field, index, e.target.value))}
              disabled={disabled}
              maxLength={META_LIMITS[field]?.api_max}
              placeholder="Another way to say the same thing"
              className={`w-full text-[12px] px-2.5 py-1.5 rounded-md border border-slate/20 bg-card text-ink focus:outline-none focus:ring-2 focus:ring-plum/30 ${multiline ? "resize-y min-h-[38px]" : ""} ${disabled ? "opacity-50" : ""}`}
            />
          </div>
        );
      })}

      {!atCap && (
        <button
          type="button"
          onClick={() => onChange(withNewCopyVariant(copy, field, META_TEXT_MAX))}
          disabled={disabled}
          className="self-start flex items-center gap-1 text-[11px] text-slate/60 hover:text-ink transition-colors disabled:opacity-40"
        >
          <PlusIcon className="w-3 h-3" />
          Add another wording
        </button>
      )}
    </div>
  );
}
