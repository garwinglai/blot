"use client";

import { useEffect, useState } from "react";
import { ChevronDownIcon } from "@heroicons/react/24/outline";

// "Make your own version" hint. Sits above the tabs (dragging a saved ad into
// chat to generate your own version). Expanded the first time, then collapses
// and stays collapsed across reloads so it stops taxing return visits once the
// user has read it.
const SEEN_KEY = "blot.researchTip.seen";

export default function ResearchTip() {
  // Start collapsed to match the server render, then open on the very first
  // client visit (before the user has seen it) to avoid a hydration mismatch.
  const [open, setOpen] = useState(false);
  useEffect(() => {
    try {
      if (!localStorage.getItem(SEEN_KEY)) {
        setOpen(true);
        localStorage.setItem(SEEN_KEY, "1");
      }
    } catch {
      /* private mode / storage disabled — just stay collapsed */
    }
  }, []);

  return (
    <div className="px-1">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="inline-flex items-center gap-1 text-xs text-slate hover:text-ink transition-colors"
      >
        <span>Drag any saved ad into chat and Blot makes your own version</span>
        <ChevronDownIcon className={`w-3.5 h-3.5 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <ol className="mt-2 space-y-1.5 rounded-lg border border-slate/15 bg-slate/[0.03] p-3 text-xs text-ink">
          <li className="flex gap-2">
            <span className="text-slate/65">1</span>
            <span>Drag a saved ad into chat.</span>
          </li>
          <li className="flex gap-2">
            <span className="text-slate/65">2</span>
            <span>Add a photo of your product.</span>
          </li>
          <li className="flex gap-2">
            <span className="text-slate/65">3</span>
            <span>Want the person in it to be you? Add a photo of your face too.</span>
          </li>
        </ol>
      )}
    </div>
  );
}
