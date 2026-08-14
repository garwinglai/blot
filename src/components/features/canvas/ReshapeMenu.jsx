"use client";

import { useState } from "react";
import { ArrowsPointingOutIcon } from "@heroicons/react/24/outline";

// The ad ratios. value = width / height. No "Free" — a reshape needs a concrete
// target shape. Every one of these is a ratio the model renders natively; 1.91:1
// used to sit at the bottom and is gone because it isn't one, so it came back as
// a 16:9 file under a label that said otherwise. 16:9 is what Meta's link and
// right-column placements take anyway.
const RATIOS = [
  { label: "1:1", value: 1, hint: "Square" },
  { label: "4:5", value: 4 / 5, hint: "Feed" },
  { label: "9:16", value: 9 / 16, hint: "Story / Reel" },
  { label: "16:9", value: 16 / 9, hint: "Landscape" },
];

/**
 * Reshape tool — pick an ad ratio and the AI lays the SAME picture out again at
 * that shape: the subject rescaled and repositioned for the new frame, text
 * moved to where it belongs in it, background continued into the space that
 * opens up. Nothing is cropped (manual crop covers trimming) and nothing is
 * replaced — same content, new composition.
 *
 * Pick-and-go: choosing a ratio runs immediately, so it's a popover, not an
 * Apply/Cancel mode.
 */
export default function ReshapeMenu({ disabled, onPick }) {
  const [open, setOpen] = useState(false);

  const pick = (r) => {
    if (disabled) return;
    setOpen(false);
    onPick(r.value);
  };

  // The trigger always opens — even with no image — so the ratios are
  // discoverable. The ratio rows themselves are what's gated.
  return (
    <div className="relative flex items-center p-0.5 bg-slate/10 rounded-lg">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        title="Reshape with AI"
        className="flex items-center gap-1.5 px-2.5 py-1.5 text-[13px] font-medium rounded-md text-slate hover:text-ink hover:bg-paper transition-colors"
      >
        <ArrowsPointingOutIcon className="w-4 h-4" />
        AI Reshape
      </button>

      {open && (
        <>
          {/* Click-away backdrop. */}
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-full mt-1 z-40 w-52 p-1 bg-paper border border-slate/15 rounded-lg shadow-md">
            <div className="px-2 pt-1 pb-1.5">
              <p className="text-[10px] uppercase tracking-wide text-slate/50">Reshape to</p>
              <p className="text-[11px] text-slate/70 leading-snug mt-0.5">
                {disabled
                  ? "Add an image first, then Blot lays it out for the new shape."
                  : "Same picture, laid out again to fit the new shape."}
              </p>
            </div>
            {RATIOS.map((r) => (
              <button
                key={r.label}
                type="button"
                onClick={() => pick(r)}
                disabled={disabled}
                className="flex items-center justify-between gap-3 w-full px-2 py-1.5 text-[12px] text-slate hover:text-ink hover:bg-slate/10 rounded text-left transition-colors disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-slate"
              >
                <span className="font-medium">{r.label}</span>
                <span className="text-[10px] text-slate/50">{r.hint}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
