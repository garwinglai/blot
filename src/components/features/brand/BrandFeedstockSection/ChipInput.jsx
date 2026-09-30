"use client";

import { useState } from "react";
import { Input, useFieldsReadOnly } from "@/components/ui";
import { LockToggle } from "../LockToggle";

/**
 * Generic chip input — items can be strings only. RestrictedTopicsField
 * uses its own variant for the { topic, reason } shape.
 *
 * Optional per-item locks: pass `isItemLocked(value)` and `onToggleItemLock(value)`
 * and each chip gets a lock. Without them the chips are plain.
 */
export default function ChipInput({
  items = [],
  onChange,
  placeholder = "Type and press Enter to add",
  maxItems = 20,
  maxLength,
  isItemLocked,
  onToggleItemLock,
}) {
  const [input, setInput] = useState("");
  const readOnly = useFieldsReadOnly();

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
              {onToggleItemLock && (
                <LockToggle
                  locked={Boolean(isItemLocked?.(value))}
                  label={String(value)}
                  onToggle={() => onToggleItemLock(value)}
                  className="-my-1 ml-1"
                />
              )}
              {!readOnly && (
                <button
                  type="button"
                  onClick={() => handleRemove(value)}
                  className="text-slate hover:text-apricot ml-1"
                  aria-label={`Remove ${String(value)}`}
                >
                  ×
                </button>
              )}
            </span>
          ))}
        </div>
      )}
{/* ⚠️ READ-ONLY HIDES THE CONTROLS, IT DOES NOT DISABLE THEM. An add box
          you cannot add from and a remove cross that does nothing are worse
          than no controls at all: they invite a click and then ignore it. What
          is left is the list, which is the part worth reading. See
          ReadOnlyFields. */}
      {!readOnly && (
      <div className="flex gap-2 items-start w-3/4 max-w-md">
        <Input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          maxLength={maxLength}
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
      )}
    </div>
  );
}
