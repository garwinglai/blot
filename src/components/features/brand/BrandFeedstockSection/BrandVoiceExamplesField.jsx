"use client";

import { useState } from "react";
import { TextArea, useFieldsReadOnly } from "@/components/ui";
import FieldHeader from "./FieldHeader";

const MAX_ITEMS = 5;
const MAX_LEN = 280;

export default function BrandVoiceExamplesField({ items = [], onChange }) {
  const [draft, setDraft] = useState("");
  const readOnly = useFieldsReadOnly();

  function add() {
    const v = draft.trim();
    if (!v) return;
    if (items.length >= MAX_ITEMS) return;
    if (items.includes(v)) {
      setDraft("");
      return;
    }
    onChange([...items, v.slice(0, MAX_LEN)]);
    setDraft("");
  }

  function remove(idx) {
    onChange(items.filter((_, i) => i !== idx));
  }

  function edit(idx, next) {
    const trimmed = next.slice(0, MAX_LEN);
    const updated = [...items];
    updated[idx] = trimmed;
    onChange(updated);
  }

  return (
    <div>
      <FieldHeader
        title="Voice examples"
        right={
          <span className="text-xs text-slate">
            {items.length}/{MAX_ITEMS}
          </span>
        }
      />
      <div className="space-y-2 max-w-2xl">
        {items.map((line, idx) => (
          <div key={idx} className="flex items-start gap-2">
            <TextArea
              value={line}
              onChange={(e) => edit(idx, e.target.value)}
              rows={1}
              autoGrow
              className="flex-1"
            />
            {!readOnly && (
              <button
                type="button"
                onClick={() => remove(idx)}
                className="text-slate hover:text-apricot text-lg pt-1"
                aria-label="Remove example"
              >
                ×
              </button>
            )}
          </div>
        ))}
{/* ⚠️ READ-ONLY HIDES THE CONTROLS, IT DOES NOT DISABLE THEM. An add box
          you cannot add from and a remove cross that does nothing are worse
          than no controls at all: they invite a click and then ignore it. What
          is left is the list, which is the part worth reading. See
          ReadOnlyFields. */}
        {!readOnly && items.length < MAX_ITEMS && (
          <div className="flex items-start gap-2">
            <TextArea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="e.g. We don't believe in 90-day miracles. We believe in calming your skin in the time it takes to drink your morning coffee."
              rows={1}
              autoGrow
              className="flex-1"
            />
            <button
              type="button"
              onClick={add}
              disabled={!draft.trim()}
              className="text-xs bg-plum text-on-plum px-3 py-2 rounded-md hover:bg-plum/90 disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
            >
              Add
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
