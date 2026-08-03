"use client";

import { useState } from "react";

/**
 * The prompt an AI image was generated from, shown wherever that image is
 * previewed (asset library, plan ad preview, canvas details).
 *
 * Renders nothing without a prompt, so uploads and pre-existing assets simply
 * don't grow an empty section. Long prompts clamp to three lines with a
 * Show more toggle — the full text is always reachable, never truncated away.
 */
export default function PromptDetail({ prompt, label = "Prompt", className = "" }) {
  const [expanded, setExpanded] = useState(false);
  const text = typeof prompt === "string" ? prompt.trim() : "";
  if (!text) return null;

  // Only offer the toggle when there's meaningfully more to read; a two-line
  // prompt with a "Show more" that reveals nothing is just noise.
  const isLong = text.length > 180;

  return (
    <div className={`min-w-0 ${className}`}>
      <p className="text-[11px] font-medium uppercase tracking-wide text-slate/60">{label}</p>
      <p
        className={`mt-1 text-[12px] leading-snug text-ink whitespace-pre-wrap break-words ${
          isLong && !expanded ? "line-clamp-3" : ""
        }`}
      >
        {text}
      </p>
      {isLong && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="mt-1 text-[11px] font-medium text-plum hover:text-plum/80"
        >
          {expanded ? "Show less" : "Show more"}
        </button>
      )}
    </div>
  );
}
