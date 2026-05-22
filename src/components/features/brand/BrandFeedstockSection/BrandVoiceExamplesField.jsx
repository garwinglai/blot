"use client";

import { useState } from "react";
import { TextArea } from "@/components/ui";
import FieldHeader from "./FieldHeader";

const MAX_ITEMS = 5;
const MAX_LEN = 280;

/**
 * Brand voice examples — multi-line example sentences that show how
 * the brand actually sounds. Per Anthropic prompting best practices,
 * concrete examples calibrate LLM tone better than adjective lists,
 * so this is the highest-leverage brand-voice signal.
 */
export default function BrandVoiceExamplesField({ items = [], onChange }) {
  const [draft, setDraft] = useState("");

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
        title="Brand voice examples"
        description="3-5 actual brand sentences showing how the brand sounds. The single highest-leverage brand-voice signal — examples beat adjectives."
      />
      <div className="space-y-2 max-w-2xl">
        {items.map((line, idx) => (
          <div key={idx} className="flex items-start gap-2">
            <TextArea
              value={line}
              onChange={(e) => edit(idx, e.target.value)}
              rows={2}
              className="text-[13px] flex-1"
            />
            <button
              type="button"
              onClick={() => remove(idx)}
              className="text-slate hover:text-apricot text-lg pt-1"
              aria-label="Remove example"
            >
              ×
            </button>
          </div>
        ))}
        {items.length < MAX_ITEMS && (
          <div className="flex items-start gap-2">
            <TextArea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="e.g. We don't believe in 90-day miracles. We believe in calming your skin in the time it takes to drink your morning coffee."
              rows={2}
              className="text-[13px] flex-1"
            />
            <button
              type="button"
              onClick={add}
              disabled={!draft.trim()}
              className="text-[12px] bg-plum text-white px-3 py-2 rounded-md hover:bg-plum/90 disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
            >
              Add
            </button>
          </div>
        )}
        <p className="text-[11px] text-slate/60">
          {items.length}/{MAX_ITEMS} examples · {MAX_LEN} chars each
        </p>
      </div>
    </div>
  );
}
