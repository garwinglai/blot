"use client";

import { useState } from "react";
import { ArrowsPointingOutIcon } from "@heroicons/react/24/outline";
import AdPreviewModal from "./AdPreviewModal";

/**
 * Wraps a thumbnail (Ads table cell, Assets grid tile) and turns it into the
 * way into the full ad. Hovering reveals an expand icon; clicking opens the
 * modal. The trigger is a real button, so it's keyboard reachable and works on
 * touch, where there is no hover to reveal anything.
 *
 * `className` sizes the trigger and sets its corner radius — it hugs its
 * content by default (the fixed 48px table thumbnail) and callers pass
 * "w-full" to fill a grid cell. The scrim inherits that radius so it can't
 * square off the corners of whatever it covers.
 */
export default function AdPreview({ creative, className = "", children }) {
  const [isOpen, setIsOpen] = useState(false);

  const hasContent = creative?.imageUrl || creative?.thumbnailUrl || creative?.title ||
    creative?.headline || creative?.body || creative?.description;

  if (!hasContent) return children;

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        aria-label="Open ad preview"
        className={`group relative inline-block align-middle cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/50 ${className}`}
      >
        {children}
        <span className="absolute inset-0 flex items-center justify-center rounded-[inherit] bg-coal/45 opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100">
          <ArrowsPointingOutIcon className="w-5 h-5 text-white" />
        </span>
      </button>

      <AdPreviewModal creative={creative} isOpen={isOpen} onClose={() => setIsOpen(false)} />
    </>
  );
}
