"use client";

import { XMarkIcon, PlusIcon } from "@heroicons/react/24/outline";
import { META_LIMITS } from "@/lib/ai/agents/blot/creativePhase/generation/metaLimits";
import { META_TEXT_MAX } from "@/lib/ads/creative/copyVariants";
import { copyAlternates, withCopyAt, withoutCopyAt, withNewCopyVariant } from "@/lib/ads/cohortDraft/copyFields";
import CharCounter from "./CharCounter";

/**
 * The other wordings Meta rotates between, under the field they belong to.
 *
 * Meta serves one of these per impression for the life of the ad, so on a
 * campaign that runs, most of the people who see it see one of THESE lines and
 * not the one above. Copy nobody can see is copy nobody approved, and an
 * approval surface that hides four fifths of what ships is one that lies.
 *
 * ⚠️ THIS COPY HAS BEEN WRONG IN BOTH DIRECTIONS IN ONE DAY. It first said all of
 * them run when a launch could not ship them at all; then it said only the top
 * one runs, which became false the moment the push learned Meta's
 * DEGREES_OF_FREEDOM path. Whatever it says has to match what push.js actually
 * sends — see services/meta/ads/textRotation.js for what that is and why.
 *
 * Quiet by construction: the lead field keeps its full weight and these sit
 * under it as a small indented stack, so the thing the owner signs off reads
 * first and the rotation reads as detail.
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
          Meta picks between these and the one above, per person. All of them run.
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
