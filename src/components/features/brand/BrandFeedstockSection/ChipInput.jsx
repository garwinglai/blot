"use client";

import { useState } from "react";
import { Input } from "@/components/ui";

/**
 * Generic chip input — items can be strings only. RestrictedTopicsField
 * uses its own variant for the { topic, reason } shape.
 */
export default function ChipInput({
  items = [],
  onChange,
  placeholder = "Type and press Enter to add",
  maxItems = 20,
}) {
  const [input, setInput] = useState("");

  function add() {
    const v = input.trim();
    if (!v) return;
    if (items.length >= maxItems) return;
    const lower = v.toLowerCase();
    if (items.some((it) => String(it).toLowerCase() === lower)) {
      setInput("");
      return;
    }
    onChange([...items, v]);
    setInput("");
  }

  function handleKeyDown(e) {
    if (e.key === "Enter") {
      e.preventDefault();
      add();
    }
  }

  function handleRemove(value) {
    onChange(items.filter((it) => it !== value));
  }

  const atMax = items.length >= maxItems;

  return (
    <div>
      {items.length > 0 && (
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
      )}
      <div className="flex gap-2 items-start w-3/4 max-w-md">
        <Input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          disabled={atMax}
          className="flex-1"
        />
        <button
          type="button"
          onClick={add}
          disabled={!input.trim() || atMax}
          className="text-xs bg-plum text-on-plum px-3 py-2 rounded-md hover:bg-plum/90 disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
        >
          Add
        </button>
      </div>
    </div>
  );
}
