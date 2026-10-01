"use client";

import { useState } from "react";
import { PlusIcon } from "@heroicons/react/24/outline";

/** A fact the owner knows and the site does not say, added straight into its own section. */
export default function AddFact({ kind, title, placeholder, onAdd }) {
  const [text, setText] = useState("");
  const add = () => {
    if (!text.trim()) return;
    onAdd(kind, text.trim());
    setText("");
  };

  return (
    <div className="flex items-center gap-2 rounded-md border border-dashed border-silver px-3 h-9 focus-within:border-solid focus-within:border-transparent focus-within:ring-2 focus-within:ring-plum transition-colors">
      <PlusIcon className="w-4 h-4 text-slate shrink-0" aria-hidden="true" />
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") add(); }}
        placeholder={placeholder}
        aria-label={`Add to ${title}`}
        className="flex-1 min-w-0 text-sm text-ink bg-transparent placeholder:text-slate outline-none"
      />
      {text.trim() && (
        <button type="button" onClick={add} className="text-xs font-medium text-plum hover:text-plum/80 shrink-0">
          Add
        </button>
      )}
    </div>
  );
}
