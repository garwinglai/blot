"use client";

import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/24/outline";

// The arrows render in two places and only one pair is visible at a time. On
// desktop they flank the frame. On a phone there is no room outside, so they
// float over the frame at its vertical middle.
//
// All colour comes from the caller, because the two placements need different
// grounds and Tailwind does not guarantee a className beats a conflicting base
// class. The base holds layout and behaviour only.
export default function ShowcaseArrows({ dir, onClick, label, className = "" }) {
  const Icon = dir === "prev" ? ChevronLeftIcon : ChevronRightIcon;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className={`grid shrink-0 place-items-center rounded-full transition-colors ${className}`}
    >
      <Icon className="h-4 w-4 md:h-5 md:w-5" strokeWidth={1.8} />
    </button>
  );
}
