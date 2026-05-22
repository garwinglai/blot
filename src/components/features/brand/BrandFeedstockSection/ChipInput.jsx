"use client";

import { useState } from "react";
import { Input } from "@/components/ui";

/**
 * Generic chip input — used by PainPointsField, UseCasesField,
 * BrandVoiceExamplesField. Adds on Enter; duplicates are silently
 * de-duped (case-insensitive).
 *
 * Items can be either plain strings OR { text } objects when a richer
 * shape is needed (RestrictedTopicsField uses its own variant; this
 * component handles strings only).
 */
export default function ChipInput({
  items = [],
  onChange,
  placeholder = "Type and press Enter to add",
  maxItems = 20,
  emptyHint = null,
}) {
  const [input, setInput] = useState("");

  function handleKeyDown(e) {
    if (e.key !== "Enter") return;
    const v = input.trim();
    if (!v) return;
    e.preventDefault();
    if (items.length >= maxItems) return;
    const lower = v.toLowerCase();
    const duplicate = items.some((it) => String(it).toLowerCase() === lower);
    if (duplicate) {
      setInput("");
      return;
    }
    onChange([...items, v]);
    setInput("");
  }

  function handleRemove(value) {
    onChange(items.filter((it) => it !== value));
  }

  return (
    <div>
      <div className="flex flex-wrap gap-2 mb-2">
        {items.map((value) => (
          <span
            key={String(value)}
            className="inline-flex items-center gap-1 px-3 py-1 bg-silver/30 text-ink text-sm rounded-md"
          >
            {String(value)}
            <button
              type="button"
              onClick={() => handleRemove(value)}
              className="text-slate hover:text-apricot ml-1"
              aria-label={`Remove ${String(value)}`}
            >
              ×
            </button>
          </span>
        ))}
      </div>
      <div className="w-3/4 max-w-md">
        <Input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          disabled={items.length >= maxItems}
        />
      </div>
      {items.length === 0 && emptyHint && (
        <p className="text-[11px] text-slate/60 mt-1.5">{emptyHint}</p>
      )}
      {items.length >= maxItems && (
        <p className="text-[11px] text-slate/60 mt-1">Max {maxItems} items.</p>
      )}
    </div>
  );
}
