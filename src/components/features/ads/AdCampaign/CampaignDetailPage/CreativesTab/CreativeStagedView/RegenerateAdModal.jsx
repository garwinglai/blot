"use client";

import { useState } from "react";
import { Modal } from "@/components/ui";

/**
 * Modal triggered by the "Regenerate ad" button. User checks which copy
 * fields they want Blot to redraft for the focused ad, then clicking
 * Regenerate posts a chat message via the existing `blot:auto-send`
 * pipeline ("Regenerate the headline and hook for ad N."). Blot reads
 * that, regenerates only those fields, and the SWR poll + per-field
 * cache push handle pulling the new values into the form.
 *
 * Asset is intentionally excluded — asset regen is a separate flow
 * (image generation) that doesn't fit alongside text regen.
 */

const REGEN_FIELDS = [
  { key: "hook", label: "Hook", phrase: "hook" },
  { key: "headline", label: "Headline", phrase: "headline" },
  { key: "primary_text", label: "Primary text", phrase: "primary text" },
  { key: "description", label: "Description", phrase: "description" },
];

function joinHuman(words) {
  if (words.length === 0) return "";
  if (words.length === 1) return words[0];
  if (words.length === 2) return `${words[0]} and ${words[1]}`;
  return `${words.slice(0, -1).join(", ")}, and ${words[words.length - 1]}`;
}

export default function RegenerateAdModal({ isOpen, onClose, adIndex, onConfirm }) {
  const [selected, setSelected] = useState(() => new Set());

  const toggle = (key) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleClose = () => {
    setSelected(new Set());
    onClose?.();
  };

  const handleRegen = () => {
    if (selected.size === 0) return;
    const chosenKeys = REGEN_FIELDS
      .filter((f) => selected.has(f.key))
      .map((f) => f.key);
    const phrases = REGEN_FIELDS
      .filter((f) => selected.has(f.key))
      .map((f) => f.phrase);
    const message = `Regenerate the ${joinHuman(phrases)} for ad ${adIndex + 1}.`;
    onConfirm?.(message, chosenKeys);
    setSelected(new Set());
    onClose?.();
  };

  return (
    <Modal isOpen={isOpen} onClose={handleClose} title="Regenerate parts of this ad" showCloseButton>
      <p className="text-[12px] text-slate/70 mb-4">
        Pick which parts to redraft. Blot will regenerate only what you select.
      </p>
      <div className="space-y-1 mb-5">
        {REGEN_FIELDS.map((field) => {
          const checked = selected.has(field.key);
          return (
            <label
              key={field.key}
              className="flex items-center gap-2.5 cursor-pointer hover:bg-slate/5 px-2 py-1.5 rounded-md transition-colors"
            >
              <input
                type="checkbox"
                checked={checked}
                onChange={() => toggle(field.key)}
                className="w-4 h-4 rounded border-slate/30 text-plum focus:ring-plum/30 cursor-pointer"
              />
              <span className="text-[13px] text-ink">{field.label}</span>
            </label>
          );
        })}
      </div>
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={handleClose}
          className="px-3 py-1.5 rounded-md text-[12px] font-medium text-ink hover:bg-slate/10 transition-colors"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={handleRegen}
          disabled={selected.size === 0}
          className="px-3 py-1.5 rounded-md text-[12px] font-medium bg-coal text-cream hover:bg-coal/85 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          Regenerate
        </button>
      </div>
    </Modal>
  );
}
