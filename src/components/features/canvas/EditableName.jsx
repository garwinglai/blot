"use client";

import { useState, useEffect } from "react";

/**
 * Inline-editable image name. Click the name to edit; Enter or blur commits,
 * Escape cancels. The draft resyncs when the underlying value changes (e.g. the
 * user switches to a different image). In-memory only — see useCanvasStudio.
 */
export default function EditableName({ value, onCommit }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    setDraft(value);
  }, [value]);

  const commit = () => {
    setEditing(false);
    const next = draft.trim();
    if (next && next !== value) onCommit(next);
    else setDraft(value);
  };

  if (editing) {
    return (
      <input
        autoFocus
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
          if (e.key === "Escape") {
            setDraft(value);
            setEditing(false);
          }
        }}
        className="w-[140px] rounded border border-plum/40 bg-paper px-1 py-0.5 text-right text-[12px] font-medium text-ink outline-none"
      />
    );
  }

  return (
    <button
      type="button"
      onClick={() => setEditing(true)}
      className="max-w-[140px] truncate text-right text-[12px] font-medium text-ink hover:underline"
      title="Click to rename"
    >
      {value}
    </button>
  );
}
