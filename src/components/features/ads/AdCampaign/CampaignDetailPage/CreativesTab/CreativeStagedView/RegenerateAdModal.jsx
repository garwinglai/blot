"use client";

import { useState } from "react";
import { Modal } from "@/components/ui";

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

const COPY_FIELDS = [
  { key: "headline", label: "Headline", phrase: "headline" },
  { key: "primary_text", label: "Primary text", phrase: "primary text" },
  { key: "description", label: "Description", phrase: "description" },
];

const IMAGE_KEY = "__image__";

// The picture is called what it is on this ad, so the checkbox matches what the
// Format field above it says.
function imageLabel(mediaType) {
  if (mediaType === "carousel") return "Carousel images";
  if (mediaType === "video") return "Ad video";
  return "Ad image";
}

function imagePhrase(mediaType) {
  if (mediaType === "carousel") return "the carousel images";
  if (mediaType === "video") return "the ad video";
  return "the ad image";
}

function joinHuman(words) {
  if (words.length === 0) return "";
  if (words.length === 1) return words[0];
  if (words.length === 2) return `${words[0]} and ${words[1]}`;
  return `${words.slice(0, -1).join(", ")}, and ${words[words.length - 1]}`;
}

export default function RegenerateAdModal({ isOpen, onClose, adIndex, mediaType = "image", onConfirm }) {
  const [selected, setSelected] = useState(() => new Set());

  const options = [
    { key: IMAGE_KEY, label: imageLabel(mediaType) },
    ...COPY_FIELDS,
  ];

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
    const phrases = [];
    if (selected.has(IMAGE_KEY)) phrases.push(imagePhrase(mediaType));
    for (const f of COPY_FIELDS) if (selected.has(f.key)) phrases.push(`the ${f.phrase}`);
    // Named parts and an explicit "show me first" — the tool description already
    // routes a regenerate ask to the approval card, and this leaves no room to
    // read the request as permission to write.
    //
    // Deliberately says nothing about WHAT should change. Clicking a button is
    // not a brief: the picture they have came out of a considered prompt, and
    // re-rolling it blind usually lands in the same place for the same money.
    // Blot asks one question first (see propose_ad_regeneration), so this must
    // not read as a direction it already has.
    // ⚠️ NO AD NUMBER IN THE SENTENCE. This said "for ad ${adIndex + 1}" — a
    // 1-based number crossing into a model whose ad_index is 0-based, with nothing
    // telling it which convention it was reading. The ad's identity now rides in
    // the auto-send payload as data, where it cannot be off by one, and the words
    // just say which ad in the only terms that stay true: this one.
    onConfirm?.(
      `Regenerate ${joinHuman(phrases)} for this ad. Show me the new version for approval before changing anything.`,
    );
    setSelected(new Set());
    onClose?.();
  };

  return (
    <Modal isOpen={isOpen} onClose={handleClose} title="Regenerate parts of this ad" showCloseButton>
      <p className="text-[12px] text-slate/70 mb-4">
        Pick which parts to redraft. Blot picks it up in chat, checks what you
        want different, and shows you the new version before anything changes here.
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
