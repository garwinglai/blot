"use client";

import { useState } from "react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import { IconButton } from "@/components/ui";
import { LockToggle } from "../../../brand/LockToggle";

/**
 * One fact, shown as the field it is. Click the words to reword it, the cross to remove it for
 * good. A quote kind keeps its marks, since those are someone's exact words.
 *
 * The lock sits first in the row. While its whole section is locked (`held`) it shows locked and
 * cannot be turned off from here, since the section's lock is the one keeping it.
 */
export default function FactRow({ fact, quote = false, lock = null, onEdit, onRemove }) {
  const [draft, setDraft] = useState(null);
  const editing = draft !== null;
  const save = () => {
    const text = (draft || "").trim();
    if (text && text !== fact.text) onEdit(fact.id, text);
    setDraft(null);
  };

  return (
    <li
      className={`group flex items-start gap-1 rounded-md border bg-paper ${lock ? "pl-1" : "pl-3"} pr-1 py-1 transition-colors ${
        editing ? "border-transparent ring-2 ring-plum" : "border-silver/60 hover:border-plum/50"
      }`}
    >
      {lock && (
        <LockToggle
          locked={lock.locked || lock.held}
          disabled={lock.held}
          label={fact.text.length > 40 ? `${fact.text.slice(0, 40)}...` : fact.text}
          onToggle={lock.onToggle}
          className="shrink-0"
        />
      )}
      {editing ? (
        <textarea
          autoFocus
          rows={1}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); save(); }
            if (e.key === "Escape") setDraft(null);
          }}
          aria-label="Edit fact"
          className="flex-1 min-w-0 py-1 text-sm leading-relaxed text-ink bg-transparent outline-none resize-none field-sizing-content"
        />
      ) : (
        <button
          type="button"
          onClick={() => setDraft(fact.text)}
          className="flex-1 min-w-0 py-1 text-left text-sm leading-relaxed text-ink"
        >
          {quote ? `"${fact.text}"` : fact.text}
        </button>
      )}
      <IconButton
        icon={XMarkIcon}
        label="Remove"
        variant="ghost"
        size="xs"
        onClick={() => onRemove(fact.id)}
        className="shrink-0 opacity-50 group-hover:opacity-100 focus-visible:opacity-100"
      />
    </li>
  );
}
