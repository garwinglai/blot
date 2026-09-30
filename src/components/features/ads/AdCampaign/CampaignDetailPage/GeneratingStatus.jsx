"use client";

import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ChevronDownIcon } from "@heroicons/react/16/solid";
import { GlowEffect } from "@/components/ui";
import { GLOW_COLORS } from "@/constants/glowColors";
import StopGeneratingModal from "./StopGeneratingModal";
import GeneratingChecklist from "./GeneratingChecklist";

/**
 * "Generating creatives…" — the build's progress, floating centred above the wizard footer.
 *
 * ⚠️ IT HAS BEEN IN THREE PLACES AND EACH MOVE FIXED THE LAST ONE'S BUG. It floated
 * bottom-RIGHT first, where it covered whatever field the owner was reading and the panel's
 * edge clipped its rounded corners and its glow ring (the builder sits inside a
 * `overflow-hidden` DrawerBoundary). So it moved INTO the footer bar beside Review, which
 * cropped nothing — until the campaign's Auto-agent landed on that same one-line row and the
 * two fought for it. It now floats again, but CENTRED and width-capped (see BuilderFooter's
 * Bar): clear of both panel edges, so nothing crops it, and over the middle of the pane
 * rather than the fields along its edges.
 *
 * ⚠️ SO DO NOT PIN IT TO AN EDGE AGAIN. Centred is not a style choice here, it is the only
 * position that is neither clipped nor in the way.
 *
 * Editing is locked during this window (a half-built plan shouldn't be edited under the
 * user), so it says why, counts what has landed, and lists every ad with a tick as each one
 * lands (owner call 2026-09-29). A ticked ad opens from the list, to look at while the rest
 * build; the ad page itself shows no counts.
 *
 * The count is the progress: no percentage, no bar, just how many of the ads are done,
 * which is the only number anything here actually knows.
 *
 * It folds to one row (owner call 2026-09-29): the list and the second line slide away so the
 * fields behind it can be read, and the count, View ads and Stop stay.
 *
 * Stop ends the build and keeps the ads already made. ⚠️ It asks first — see
 * StopGeneratingModal. It is a square, not an ✕: an ✕ next to a progress indicator reads
 * as "dismiss this", and dismissing is the opposite of what it does.
 */
export default function GeneratingStatus({ onViewAds, onCancel, done = 0, total = 0, ads = [], onGoToAd = null }) {
  const [stopping, setStopping] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [open, setOpen] = useState(true);
  const reduceMotion = useReducedMotion();
  const fold = { duration: reduceMotion ? 0 : 0.24, ease: [0.22, 0.61, 0.36, 1] };
  const remaining = total > done ? total - done : 0;

  async function handleCancel() {
    if (stopping) return;
    setConfirmOpen(false);
    setStopping(true);
    try {
      await onCancel();
    } finally {
      // Deliberately not reset on success: the card unmounts when the draft
      // leaves `generating`, and flipping the label back to "stop" in the gap
      // before that would read as though the click didn't take.
      setStopping(false);
    }
  }

  /**
   * ⚠️ NO ALIGNMENT OF ITS OWN, ON PURPOSE. Its position is BuilderFooter's to decide — the
   * card is centred by the floating wrapper there — and an `mr-auto` or `ml-auto` here is how
   * it previously ended up marooned at one edge of the bar while the controls sat at the other.
   * This component owns the card; the bar owns where the card goes.
   */
  return (
    <div className="relative min-w-0">
      {/* The composer's working ring (ChatInput, ComposerPill): the same rotating
          brand glow, masked to a ~1.5px band so it traces the edge instead of
          washing the card. Its colours are the --glow-* tokens, which flip with
          the theme in CSS. Frozen under reduced motion; the spinner still turns. */}
      {/**
        * ⚠️ THE RADIUS BELONGS ON THE MASKED ELEMENT, NOT ONLY ON THE GLOW INSIDE IT. The
        * mask subtracts this div's own content box from its padding box, and a div with no
        * radius has SQUARE boxes — so the hole had square corners while the glow inside was
        * rounded, and the four corners were the one place with glow missing and nothing
        * subtracted. The ring drew as four disconnected edges. ChatInput's ring has always
        * set the radius here; this one set it one level in.
        *
        * Inset and padding are the same 1.5px, so the band is even and its inner edge lands
        * exactly on the card's own rounded edge.
        */}
      <div
        className="absolute -inset-[1.5px] p-[1.5px] pointer-events-none"
        aria-hidden="true"
        style={{
          borderRadius: "calc(0.75rem + 1.5px)",
          WebkitMask: "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
          WebkitMaskComposite: "xor",
          maskComposite: "exclude",
        }}
      >
        <GlowEffect
          colors={GLOW_COLORS}
          mode={reduceMotion ? "static" : "rotate"}
          blur="none"
          duration={5}
          style={{ borderRadius: "calc(0.75rem + 1.5px)" }}
        />
      </div>
      <div className="relative rounded-xl border border-transparent bg-raised shadow-[0_2px_10px_-4px_rgba(15,23,42,0.18)]">
        <AnimatePresence initial={false}>
          {open && ads.length > 0 && (
            <motion.div
              key="list"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={fold}
              className="overflow-hidden"
            >
              <div className="border-b border-hairline pt-1.5">
                <GeneratingChecklist ads={ads} onGoToAd={onGoToAd} />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        <div className="relative flex items-center gap-3 px-3.5 py-2">
          <span className="w-4 h-4 rounded-full border-2 border-plum/25 border-t-plum animate-spin shrink-0" />
          <div className="min-w-0">
            <p className="text-[12px] font-medium text-ink flex items-baseline gap-2">
              <span>{stopping ? "Stopping…" : "Generating creatives…"}</span>
              {!stopping && total > 0 && (
                <span className="text-slate font-normal tabular-nums">{done} of {total} done</span>
              )}
            </p>
            <AnimatePresence initial={false}>
              {open && (
                <motion.p
                  key="why"
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={fold}
                  className="overflow-hidden text-[11px] text-slate truncate"
                >
                  {stopping
                    ? "Finishing the ad in progress, then stopping."
                    : "Open a finished ad to look. Editing unlocks once they all finish."}
                </motion.p>
              )}
            </AnimatePresence>
          </div>
          {onViewAds && (
            <button
              type="button"
              onClick={onViewAds}
              className="shrink-0 px-2.5 py-1.5 rounded-lg bg-plum/10 text-plum text-[12px] font-medium hover:bg-plum/15 transition-colors whitespace-nowrap"
            >
              View ads
            </button>
          )}
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-label={open ? "Collapse" : "Expand"}
            title={open ? "Collapse" : "Expand"}
            className="shrink-0 w-7 h-7 grid place-items-center rounded-lg text-slate hover:text-ink hover:bg-slate/10 transition-colors"
          >
            <ChevronDownIcon aria-hidden="true" className={`w-4 h-4 transition-transform duration-[240ms] ease-out motion-reduce:transition-none ${open ? "" : "rotate-180"}`} />
          </button>
          {onCancel && (
            <button
              type="button"
              onClick={() => setConfirmOpen(true)}
              disabled={stopping}
              aria-label="Stop generating ads"
              className="shrink-0 w-7 h-7 grid place-items-center rounded-lg text-slate hover:text-ink hover:bg-slate/10 disabled:opacity-40 disabled:hover:bg-transparent transition-colors"
            >
              <svg viewBox="0 0 16 16" className="w-3.5 h-3.5" aria-hidden="true">
                <rect x="4" y="4" width="8" height="8" rx="1.5" fill="currentColor" />
              </svg>
            </button>
          )}
        </div>
      </div>
      <StopGeneratingModal
        isOpen={confirmOpen}
        remaining={remaining}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={handleCancel}
      />
    </div>
  );
}
