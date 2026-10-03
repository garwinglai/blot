"use client";

import { useState } from "react";
import { Modal } from "@/components/ui";
import { WHOLE_KEY, IMAGE_KEY, COPY_FIELDS, imageLabel, toggleSelection, regenerateMessage } from "./regenerateRequest";

/**
 * Modal triggered by the "Regenerate ad" button. User checks which parts of the
 * focused ad they want Blot to redraft.
 *
 * Picking the parts is the whole job here — the request goes into chat via the
 * existing `blot:auto-send` pipe, Blot calls propose_ad_regeneration, and the
 * result comes back as an approval card with everything pre-checked. NOTHING on
 * the ad changes until the user approves there, so this modal never writes and
 * never needs to know whether the work succeeded.
 *
 * Chat, not a direct call, because the card is where the user reacts: "shorter
 * headline", "different scene". That conversation only works if the request
 * started in the conversation.
 */

export default function RegenerateAdModal({ isOpen, onClose, adIndex, mediaType = "image", onConfirm }) {
  const [selected, setSelected] = useState(() => new Set());

  // "Entire ad" only on a single image for now: the whole-ad redo runs on the one ad writer, which
  // draws single images (carousel and video join in migration item 4).
  const options = [
    ...(mediaType === "image" ? [{ key: WHOLE_KEY, label: "Entire ad" }] : []),
    { key: IMAGE_KEY, label: imageLabel(mediaType) },
    ...COPY_FIELDS,
  ];

  const toggle = (key) => setSelected((prev) => toggleSelection(prev, key));

  const handleClose = () => {
    setSelected(new Set());
    onClose?.();
  };

  const handleRegen = () => {
    // Named parts and an explicit "show me first", so nothing reads as permission to write. It
    // says nothing about WHAT should change: clicking a button is not a brief, and Blot asks first.
    const message = regenerateMessage(selected, mediaType);
    if (!message) return;
    onConfirm?.(message);
    setSelected(new Set());
    onClose?.();
  };

  return (
    <Modal isOpen={isOpen} onClose={handleClose} title="Regenerate parts of this ad" showCloseButton>
      <p className="text-[12px] text-slate mb-4">
        Pick the parts to redo. One part keeps what the ad argues. The entire ad
        can argue something new. Blot asks in chat and shows you the new version
        before anything changes here.
      </p>
      <div className="space-y-1 mb-5">
        {options.map((field) => {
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
