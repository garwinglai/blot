"use client";

import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/24/outline";

// ⚠️ THE ARROWS APPEAR TWICE, IN TWO PLACES, AND ONLY ONE PAIR IS EVER VISIBLE.
//
// On a desktop they flank the frame, outside it, because a control for "show me
// the next one" belongs on the edge it pushes from and there is room to put it
// there.
//
// On a phone there is no such room — two targets and their gutters take a third
// of a 375px screen — so they float ON the frame instead, translucent, at its
// vertical middle. They briefly lived in the tab row, which cost no height and
// no overlap but put the controls a band away from the thing they move; over the
// content is where a phone carousel actually puts them, and it is where a thumb
// already is.
//
// ⚠️ ALL COLOUR COMES FROM THE CALLER. The two placements need genuinely
// different treatments — an outside button sits on paper and can be plain, an
// overlay sits on unpredictable content and needs its own ground — and Tailwind
// gives no guarantee that a className will beat a base class it conflicts with.
// So the base holds layout and behaviour only.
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
