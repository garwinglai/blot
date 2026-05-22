"use client";

import { useState } from "react";

/**
 * Copy variants editor — expanded view inside CopyRow. Three lists:
 *   - primary_texts (5 recommended)
 *   - headlines     (5 recommended)
 *   - descriptions  (5 recommended; optional row)
 *
 * Meta's "5/5/5" recommendation drives the soft cap. We let the user
 * add up to 10 of each, but show the 5-target progress indicator.
 */
const TARGET = 5;
const MAX_PER_BUCKET = 10;

const BUCKETS = [
  { key: "primary_texts", label: "Primary text", placeholder: "Body copy variant", limit: 125 },
  { key: "headlines", label: "Headline", placeholder: "Short headline", limit: 40 },
  { key: "descriptions", label: "Description", placeholder: "Sub-text under headline", limit: 30 },
];

export default function CopyExpansion({ copy, onUpdate }) {
  // Local working state — mutations commit on blur per-variant to avoid
  // round-tripping every keystroke.
  const [local, setLocal] = useState(() => ({
    primary_texts: [...(copy.primary_texts || [])],
    headlines: [...(copy.headlines || [])],
    descriptions: [...(copy.descriptions || [])],
  }));

  function commitBucket(bucketKey, nextArr) {
    const filtered = nextArr.filter((v) => v?.text != null);
    setLocal((s) => ({ ...s, [bucketKey]: filtered }));
    onUpdate({ ...local, [bucketKey]: filtered });
  }

  function addVariant(bucketKey) {
    const arr = local[bucketKey] || [];
    if (arr.length >= MAX_PER_BUCKET) return;
    commitBucket(bucketKey, [...arr, { text: "" }]);
  }

  function updateVariant(bucketKey, idx, text) {
    const arr = [...(local[bucketKey] || [])];
    arr[idx] = { ...arr[idx], text };
    commitBucket(bucketKey, arr);
  }

  function removeVariant(bucketKey, idx) {
    const arr = [...(local[bucketKey] || [])];
    arr.splice(idx, 1);
    commitBucket(bucketKey, arr);
  }

  return (
    <div className="space-y-5 mt-2">
      {BUCKETS.map((b) => {
        const items = local[b.key] || [];
        const count = items.filter((v) => v?.text?.trim()).length;
        return (
          <div key={b.key}>
            <div className="flex items-center justify-between mb-1.5">
              <p className="text-[11px] font-semibold text-slate uppercase tracking-wide">
                {b.label}
              </p>
              <p className="text-[10px] text-slate/70">
                {count}/{TARGET}{count > TARGET ? "+" : ""} variant{count === 1 ? "" : "s"}
              </p>
            </div>
            <div className="space-y-1.5">
              {items.length === 0 && (
                <p className="text-[11px] text-slate/60 italic">No variants yet.</p>
              )}
              {items.map((v, idx) => (
                <VariantInput
                  key={idx}
                  value={v?.text || ""}
                  limit={b.limit}
                  placeholder={b.placeholder}
                  onChange={(t) => updateVariant(b.key, idx, t)}
                  onRemove={() => removeVariant(b.key, idx)}
                />
              ))}
            </div>
            <button
              type="button"
              onClick={() => addVariant(b.key)}
              disabled={items.length >= MAX_PER_BUCKET}
              className="text-[11px] text-plum hover:underline mt-1.5 disabled:text-slate/40 disabled:hover:no-underline"
            >
              + Add {b.label.toLowerCase()}
            </button>
          </div>
        );
      })}
    </div>
  );
}

function VariantInput({ value, limit, placeholder, onChange, onRemove }) {
  const [draft, setDraft] = useState(value);
  const overLimit = draft.length > limit;

  return (
    <div className="flex items-start gap-2">
      <textarea
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => { if (draft !== value) onChange(draft); }}
        placeholder={placeholder}
        rows={2}
        className={`flex-1 text-[12px] bg-paper/60 border rounded-md px-2 py-1.5 focus:outline-none resize-none ${
          overLimit ? "border-apricot focus:border-apricot" : "border-slate/15 focus:border-plum"
        }`}
      />
      <div className="flex flex-col items-end gap-1 shrink-0">
        <span className={`text-[10px] ${overLimit ? "text-apricot" : "text-slate/60"}`}>
          {draft.length}/{limit}
        </span>
        <button
          type="button"
          onClick={onRemove}
          className="text-[10px] text-slate hover:text-apricot"
          aria-label="Remove variant"
        >
          ✕
        </button>
      </div>
    </div>
  );
}
