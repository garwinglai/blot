"use client";

import { useState } from "react";
import Image from "next/image";

const QUICK_EDITS = ["Remove the background", "Put it on a beach", "Change the color", "Make it brighter"];

/**
 * The AI edit input. With an area selected (Brush or Smart Select) AI edits just
 * that region; with no selection it edits/generates from the whole image (e.g.
 * "put my product on a beach"). A selection is optional, not required.
 */
export default function AIEditPanel({ hasImage, hasSelection, busy, error, onApply }) {
  const [prompt, setPrompt] = useState("");

  const apply = async () => {
    if (!prompt.trim() || !hasImage || busy) return;
    await onApply(prompt.trim());
    setPrompt("");
  };

  const inputsDisabled = !hasImage || busy === "editing";

  return (
    <div className="shrink-0 space-y-2">
      <div className="flex items-center gap-1.5 text-[13px] font-medium text-ink">
        <Image src="/logo/primary.svg" alt="Blot" width={16} height={16} className="w-4 h-4" />
        AI edit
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
        placeholder="Describe an edit or a new scene — e.g. 'put my product on a beach', or select an area and say 'remove this'."
        rows={4}
        className="w-full px-3 py-2 text-sm rounded-lg border border-slate/20 bg-paper focus:border-plum focus:ring-1 focus:ring-plum/20 outline-none resize-none disabled:opacity-50"
        disabled={inputsDisabled}
      />

      {error && <p className="text-[12px] text-apricot-deep">{error}</p>}

      <button
        type="button"
        onClick={apply}
        disabled={!prompt.trim() || !hasImage || !!busy}
        className="relative w-full py-2.5 text-sm font-medium rounded-lg bg-plum text-cream hover:bg-plum/90 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
      >
        {busy === "editing" ? "Applying…" : "Apply edit"}
        {busy !== "editing" && (
          <span className="absolute bottom-1 right-2 text-[10px] font-normal text-cream/70">⌘ ↵</span>
        )}
      </button>

      <div className="pt-1">
        <p className="text-[11px] text-slate/60 mb-1">Suggested edits</p>
        <div className="flex flex-wrap gap-1">
          {QUICK_EDITS.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => setPrompt(q)}
              disabled={inputsDisabled}
              className="px-2 py-1 text-[11px] text-slate bg-slate/10 hover:bg-slate/20 rounded-md transition-colors disabled:opacity-50"
            >
              {q}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
