"use client";

import { useState } from "react";
import { ChevronDownIcon } from "@heroicons/react/24/outline";

/**
 * Collapsible disclosure — a summary row that expands to reveal detail. Used for
 * progressive disclosure (show the headline, hide the depth until asked). Keeps
 * the surface clean while transparency stays one click away.
 *
 * @param {React.ReactNode} summary - always-visible row content (left of the chevron)
 * @param {React.ReactNode} children - revealed when open
 * @param {boolean} [defaultOpen]
 */
export default function Disclosure({ summary, children, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="rounded-lg border border-slate/15 bg-paper">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left"
      >
        <div className="min-w-0">{summary}</div>
        <ChevronDownIcon className={`w-4 h-4 shrink-0 text-slate transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && <div className="px-4 pb-4 pt-0">{children}</div>}
    </div>
  );
}
