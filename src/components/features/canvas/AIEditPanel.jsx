"use client";

import { useState } from "react";
import Image from "next/image";
import ReferenceImage from "./ReferenceImage";
import ReshapeMenu from "./ReshapeMenu";

/**
 * The AI edit input. Describe a change in plain language and the model applies it
 * to the whole image, localizing the edit itself — e.g. "put my product on a
 * beach" or "change the pee pad to a brown and white checkerboard".
 *
 * A reference image, when the user adds one, rides along with every edit, so
 * "match this style" or "put this product on the table" has something to point at.
 */
export default function AIEditPanel({
  hasImage,
  busy,
  error,
  onApply,
  onAction,
  onReshape,
  referenceUrl,
  onPickReference,
  onClearReference,
}) {
  const [prompt, setPrompt] = useState("");

  const apply = async () => {
    if (!prompt.trim() || !hasImage || busy) return;
    await onApply(prompt.trim());
    setPrompt("");
  };

  const inputsDisabled = !hasImage || busy === "editing";

  return (
    <div className="shrink-0 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[13px] font-medium text-ink">
          <Image src="/logo/primary.svg" alt="Blot" width={16} height={16} className="w-4 h-4" />
          AI edit
        </div>
        <ReshapeMenu disabled={inputsDisabled} onPick={onReshape} />
      </div>

      {!hasImage ? (
        <p className="text-[12px] text-slate/70">Add an image to start editing.</p>
      ) : null}

      <textarea
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) apply();
        }}
        placeholder="Describe a change to make."
        rows={4}
        className="w-full px-3 py-2 text-sm rounded-lg border border-slate/20 bg-paper focus:border-plum focus:ring-1 focus:ring-plum/20 outline-none resize-none disabled:opacity-50"
        disabled={inputsDisabled}
      />

      {error && <p className="text-[12px] text-apricot-deep">{error}</p>}

      <button
        type="button"
        onClick={apply}
        disabled={!prompt.trim() || !hasImage || !!busy}
        className="w-full py-2.5 text-sm font-medium rounded-lg bg-plum text-cream hover:bg-plum/90 transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2"
      >
        <span>{busy === "editing" ? "Generating…" : "Apply edit"}</span>
        {busy !== "editing" && (
          <span className="text-[11px] font-normal text-cream/70">⌘ ↵</span>
        )}
      </button>

      {/* Kept from the old quick-edit pills: background removal runs a dedicated
          cutout model (birefnet), so it is the one thing here the instruction box
          genuinely cannot do. The prompt presets went with the section. */}
      <button
        type="button"
        onClick={() => onAction("remove_bg")}
        disabled={inputsDisabled || !!busy}
        className="w-full py-1.5 text-[12px] font-medium rounded-lg text-slate hover:text-ink hover:bg-slate/10 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
      >
        Remove background
      </button>

      <ReferenceImage
        url={referenceUrl}
        disabled={inputsDisabled}
        onPick={onPickReference}
        onClear={onClearReference}
      />
    </div>
  );
}
