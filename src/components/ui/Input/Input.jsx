"use client";

import { useId } from "react";
import { useFieldsReadOnly } from "../ReadOnlyFields";

/**
 * ⚠️ "use client" BECAUSE OF useId, AND IT COSTS NOTHING HERE. Every one of the
 * 21 files that renders this component is already a client component (checked,
 * 2026-09-05), so nothing changes about how it is bundled today. The directive is
 * what stops a Server Component picking it up LATER and failing at build time on
 * a hook it never asked for. TextArea, the sibling primitive, already does this.
 *
 * ⚠️ THE LABEL USED TO BE DECORATIVE. It rendered as a `<label>` with no htmlFor
 * next to an `<input>` with no id, so nothing connected them: sighted users
 * inferred the pairing from position, and a screen reader announced "edit text,
 * blank". Verified on a live page before the fix — five identical unnamed boxes.
 * It also weakened autofill, which leans on that association, and meant clicking
 * the label did not focus the field.
 *
 * @param {string} [label]  visible label. Bound to the input by id.
 * @param {string} [error]  message under the field. Announced, see aria-describedby.
 * @param {string} [id]     override the generated id. Rarely needed.
 */
export default function Input({
  label,
  error,
  invalid = false,
  className = "",
  type = "text",
  id,
  ...props
}) {
  const showInvalid = !!error || invalid;

  /**
   * ⚠️ CALLED UNCONDITIONALLY, USED CONDITIONALLY. Rules of hooks: it cannot sit
   * behind `if (label)`. The value is only APPLIED when there is a label to bind
   * to, which is what keeps this change invisible to the 28 call sites that pass
   * no label — they render exactly the markup they rendered before, with no id
   * attribute appearing out of nowhere.
   */
  const fieldsReadOnly = useFieldsReadOnly();
  const generatedId = useId();
  const inputId = label ? id || generatedId : id;
  const errorId = error ? `${inputId || generatedId}-error` : undefined;

  return (
    <div className="w-full">
      {label && (
        <label htmlFor={inputId} className="block text-sm font-medium text-slate mb-1">
          {label}
        </label>
      )}
      <input
        id={inputId}
        type={type}
        /* ⚠️ INSIDE A ReadOnlyFields SUBTREE THE FIELD STILL SHOWS AND STILL
           SELECTS, it just refuses the edit. An explicit `readOnly` prop from
           the caller wins, so nothing that already sets one changes. */
        readOnly={props.readOnly ?? fieldsReadOnly}
        // ⚠️ The red border was the ONLY signal that a field was rejected, which
        // is a colour-only error: invisible to a screen reader and to anyone who
        // cannot distinguish it. aria-invalid states it, aria-describedby ties
        // the message below to the field so it is read out on focus rather than
        // being an orphaned line of red text.
        aria-invalid={showInvalid || undefined}
        aria-describedby={errorId}
        // ⚠️ h-9, NOT `py-2`. Padding plus a 1px border came to 38, so a field
        // next to a 36px button or filter sat 2px proud of its own row — small
        // enough to look like a mistake rather than a decision. An explicit
        // height off CONTROL_HEIGHTS is the only thing that stays aligned when
        // the text size changes. See controlStyles.
        className={`w-full h-9 px-3 rounded-md border border-silver bg-paper text-ink text-sm placeholder:text-slate focus:outline-none focus:ring-2 focus:ring-plum focus:border-transparent disabled:opacity-50 disabled:cursor-not-allowed ${
          showInvalid ? "border-apricot focus:ring-apricot" : ""
        } ${fieldsReadOnly ? "cursor-default" : ""} ${className}`}
        {...props}
      />
      {error && (
        <p id={errorId} className="mt-1 text-sm text-apricot">
          {error}
        </p>
      )}
    </div>
  );
}
