"use client";

import { useId } from "react";
import { createPortal } from "react-dom";
import { useAnchoredPopover } from "@/components/ui/SelectPopover/useAnchoredPopover";

/**
 * The explanation a field used to wear on its sleeve, folded behind an "i".
 *
 * ⚠️ THE PAGE READS AS A FORM AGAIN BECAUSE THE PROSE IS GONE FROM IT. Every
 * field carried a line of help and often a second line of Blot's reasoning, so
 * four settings filled a screen and the controls were the smallest thing on it.
 * The writing was good and still true — it is here, one click away, for the
 * reader who wants it and out of the way of the one who does not.
 *
 * Click, not hover: hover tooltips cannot be read on a touch screen and vanish
 * when you move toward them.
 *
 * ⚠️ IT FLOATS IN A PORTAL BECAUSE AN ABSOLUTE ONE GETS GUILLOTINED. The note
 * used to be `absolute left-0 w-[280px]` inside the field, so on the ad pane —
 * a narrow scroll container — half of every sentence was cut off at the pane's
 * edge, and help nobody can read is worse than no help at all. useAnchoredPopover
 * is the same machinery the select popovers use: it measures the anchor, follows
 * it on scroll, and knows the portalled half still counts as inside the control.
 * Placement is this component's own, because a note has a notch to keep pointing
 * at the "i" it came from.
 */
const W = 280;          // the note's width; the clamp math needs the number
const EDGE = 8;         // breathing room at the viewport edge
const GAP = 8;          // between the icon and the note
const NOTCH_INSET = 10; // how close the notch may sit to the note's own corner
const EST_H = 120;      // assumed height when deciding which side to open on

function place(rect) {
  if (!rect || typeof window === "undefined") return null;
  // Below unless the note would run off the bottom and there is more room above.
  const below = rect.bottom + GAP + EST_H <= window.innerHeight - EDGE
    || rect.top < window.innerHeight - rect.bottom;
  const left = Math.min(Math.max(rect.left, EDGE), Math.max(EDGE, window.innerWidth - W - EDGE));
  return {
    left,
    below,
    top: below ? rect.bottom + GAP : undefined,
    // Anchored from the bottom when it opens upward, so it grows away from the
    // icon rather than over it without anyone having measured its height.
    bottom: below ? undefined : Math.max(EDGE, window.innerHeight - rect.top + GAP),
    // The icon's centre in the note's own coordinates, so the notch points home
    // even after the clamp has slid the note sideways.
    notch: Math.min(Math.max(rect.left + rect.width / 2 - left - 4, NOTCH_INSET), W - NOTCH_INSET),
  };
}

export default function InfoTip({ label, children }) {
  const { open, setOpen, rect, anchorRef, floatRef } = useAnchoredPopover();
  const id = useId();
  const at = open ? place(rect) : null;

  return (
    <span ref={anchorRef} className="relative inline-flex align-middle">
      <button
        type="button"
        aria-label={label ? `About ${label}` : "More information"}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((v) => !v)}
        className={`flex h-4 w-4 items-center justify-center rounded-full border text-[10px] font-semibold leading-none transition-colors ${
          open ? "border-plum bg-plum text-on-plum" : "border-silver text-slate hover:border-plum hover:text-plum"
        }`}
      >
        i
      </button>
      {at && typeof document !== "undefined" && createPortal(
        <span
          id={id}
          ref={floatRef}
          role="note"
          style={{ position: "fixed", left: at.left, top: at.top, bottom: at.bottom, width: W }}
          className="z-[100] block rounded-lg border border-silver bg-card p-3 text-[12.5px] leading-relaxed text-slate shadow-lg"
        >
          {/* A notch in the brand's own card colour, so the note reads as part of
              the page rather than an operating-system tooltip. */}
          <span
            aria-hidden="true"
            style={{ left: at.notch }}
            className={`absolute h-2 w-2 rotate-45 bg-card ${
              at.below ? "-top-[5px] border-l border-t border-silver" : "-bottom-[5px] border-b border-r border-silver"
            }`}
          />
          <span className="relative block">{children}</span>
        </span>,
        document.body,
      )}
    </span>
  );
}
