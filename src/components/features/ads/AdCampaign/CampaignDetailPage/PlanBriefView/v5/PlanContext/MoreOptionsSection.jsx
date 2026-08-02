"use client";

import { useState } from "react";
import { ChevronDownIcon } from "@heroicons/react/24/outline";

// Collapsible "More options" disclosure for advanced plan settings. Returns a
// fragment (toggle button + the advanced children) rather than a wrapper div,
// so inside a card that pads its rows with [&>*]:px-4 the button and the
// revealed rows inherit that same padding and their dividers line up with the
// essential rows above. Keeps the settings people actually decide visible and
// tucks the rest behind one tap — the way Meta Ads Manager hides its depth.
//
// Works equally in a plain stacked form (the Ads editor): with no parent
// [&>*]:px-4 the button simply sits flush with the fields around it.
export default function MoreOptionsSection({ children, label = "More options", defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full flex items-center gap-1.5 py-3 text-[12px] font-medium text-slate hover:text-plum transition-colors"
      >
        <ChevronDownIcon className={`w-3.5 h-3.5 transition-transform ${open ? "rotate-180" : ""}`} />
        <span>{open ? "Fewer options" : label}</span>
      </button>
      {open && children}
    </>
  );
}
