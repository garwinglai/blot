"use client";

import { useState } from "react";
import { SettingsDrawer } from "../../SettingsKit";
import RegenerateOption from "./RegenerateOption";
import { WHOLE_KEY, IMAGE_KEY, COPY_FIELDS, imageLabel, toggleSelection, regenerateMessage } from "./regenerateRequest";

/**
 * Drawer opened by the "Regenerate ad" button. It slides in like every other edit on the page. User checks which parts of the
 * focused ad they want Blot to redraft.
 *
 * Picking the parts is the whole job here — the request goes into chat via the
 * existing `blot:auto-send` pipe, Blot calls propose_ad_regeneration, and the
 * result comes back as an approval card with everything pre-checked. NOTHING on
 * the ad changes until the user approves there, so this drawer never writes and
 * never needs to know whether the work succeeded.
 *
 * Chat, not a direct call, because the card is where the user reacts: "shorter
 * headline", "different scene". That conversation only works if the request
 * started in the conversation.
 */

export default function RegenerateAdDrawer({ isOpen, onClose, adIndex, mediaType = "image", onConfirm }) {
  const [selected, setSelected] = useState(() => new Set());

  // "Entire ad" only on a single image for now: the whole-ad redo runs on the one ad writer, which
  // draws single images (carousel and video join in migration item 4).
  const canRedoWhole = mediaType === "image";
  const parts = [{ key: IMAGE_KEY, label: imageLabel(mediaType) }, ...COPY_FIELDS];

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
    <SettingsDrawer
      isOpen={isOpen}
      onClose={handleClose}
      title="Regenerate this ad"
      description="Blot asks in chat and shows you the new version before anything here changes."
      onSave={handleRegen}
      canSave={selected.size > 0}
      saveLabel="Regenerate"
    >
      {canRedoWhole && (
        <>
          <RegenerateOption
            label="Entire ad"
            hint="A new angle, picture, and words"
            checked={selected.has(WHOLE_KEY)}
            onToggle={() => toggle(WHOLE_KEY)}
          />
          <p className="text-[12px] text-slate mt-5 mb-2">Or just these parts, same angle</p>
        </>
      )}
      <div className="space-y-2">
        {parts.map((part) => (
          <RegenerateOption
            key={part.key}
            label={part.label}
            checked={selected.has(part.key)}
            onToggle={() => toggle(part.key)}
          />
        ))}
      </div>
    </SettingsDrawer>
  );
}
