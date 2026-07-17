"use client";

import { useState, useEffect, useRef } from "react";
import { PencilIcon } from "@heroicons/react/24/outline";

/**
 * Inline name editor — the shared rename affordance across the ad hierarchy
 * (campaign title, ad set name, ad name). Shows the name with a small pencil;
 * click it to edit in place. Enter or blur commits (only when changed +
 * non-empty), Escape cancels. The draft resyncs when the underlying value
 * changes (e.g. switching ad sets) so it never shows a stale name.
 *
 * Purely presentational — the caller owns persistence via onCommit(next). Pass
 * textClassName / inputClassName so it inherits each surface's type scale.
 */
export default function InlineNameEditor({
  value,
  onCommit,
  canEdit = true,
  textClassName = "",
  inputClassName = "",
  ariaLabel = "Edit name",
  placeholder = "",
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value || "");
  const inputRef = useRef(null);

  // Resync the draft to the source whenever it changes and we're not editing —
  // switching to a different entity must not carry the old draft over.
  useEffect(() => {
    if (!editing) setDraft(value || "");
  }, [value, editing]);

  useEffect(() => {
    if (editing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editing]);

  const commit = () => {
    const next = draft.trim();
    setEditing(false);
    if (next && next !== value) onCommit?.(next);
    else setDraft(value || "");
  };

  const cancel = () => {
    setDraft(value || "");
    setEditing(false);
  };

  if (editing) {
    return (
      <input
        ref={inputRef}
        value={draft}
        placeholder={placeholder}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") { e.preventDefault(); commit(); }
          if (e.key === "Escape") { e.preventDefault(); cancel(); }
        }}
        aria-label={ariaLabel}
        className={`min-w-0 rounded-md border border-plum/40 bg-paper px-1.5 py-0.5 outline-none focus:border-plum ${inputClassName}`}
      />
    );
  }

  return (
    <span className="group/name inline-flex items-center gap-1.5 min-w-0 max-w-full">
      <span className={`truncate min-w-0 ${textClassName}`}>{value || placeholder}</span>
      {canEdit && (
        <button
          type="button"
          onClick={() => setEditing(true)}
          aria-label={ariaLabel}
          title={ariaLabel}
          className="shrink-0 p-0.5 rounded text-slate/40 hover:text-plum hover:bg-plum/5 focus:text-plum transition-colors"
        >
          <PencilIcon className="w-3.5 h-3.5" />
        </button>
      )}
    </span>
  );
}
