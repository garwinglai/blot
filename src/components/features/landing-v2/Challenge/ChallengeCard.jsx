"use client";

import { motion, AnimatePresence } from "motion/react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import { CHALLENGE } from "@/content/landing-v2";
import ChallengeCountdown from "./ChallengeCountdown";

const { widget } = CHALLENGE;

/**
 * The floating offer. One card in two states, never two components swapping:
 * the bar is always mounted, and the body opens and closes underneath it on a
 * pure height wipe. Nothing fades, so nothing flickers.
 *
 * The bar is solid plum. A white pill on a cream page was too quiet to do the
 * one job this has, which is to be noticed.
 *
 * `onDismiss` and `onOpenPlans` are in-app extras. On the landing page the offer
 * is the pitch and stays put; over someone's workspace it has to be closable,
 * and a signed-in reader can go straight to the plans.
 *
 * `expiresAt` likewise only exists in the app, where there's an account to count
 * a real deadline for. It rides as a separate pill above the card rather than
 * inside the bar, so the bar is one line of type and the clock is one glance.
 * Anonymous readers get the "limited time" pill in the body instead — saying a
 * truthful vague thing beats inventing a clock.
 */
export default function ChallengeCard({
  isExpanded,
  onToggle,
  onDetails,
  onDismiss,
  onOpenPlans,
  expiresAt,
}) {
  return (
    // The countdown is its own object, floating clear of the card and stuck to
    // its right edge. It sits outside the plum so the bar stays one clean line
    // of type, and it stays put through expand and collapse because it is a
    // sibling of the card rather than anything inside it. Closing takes it with
    // the card — the whole widget unmounts.
    //
    // The pill carries its own look (see ChallengeCountdown) so this one and the
    // one on the billing page can't drift apart. The shadow is the one thing
    // added here: this copy floats over the workspace next to a lifted card,
    // where the billing copy sits flat inside a row.
    <div className="flex flex-col items-end gap-2">
      <ChallengeCountdown
        expiresAt={expiresAt}
        className="shadow-[0_4px_16px_rgba(42,42,46,0.10)]"
      />

      {/* The card is as wide as its own words and no wider. It used to carry two
          hardcoded widths, which meant one of the two surfaces always paid for
          room it wasn't using — a lake of empty plum between title and pill.

          The 7rem floor is the BOTTOM-LEFT CORNER, kept clear. Something always
          docks there — Back to top on the landing page, the feedback widget in
          the app — so on a narrow phone the title truncates rather than reach
          across and sit on top of it. 7rem is that button (2.75rem) plus its
          1.5rem margin, this card's own 1.5rem margin, and 1.25rem of daylight
          between them.

          The shadow is deep on purpose. This floats over a cream page with a
          paper texture behind it, and a soft shadow let the card sit IN the page
          rather than over it. */}
      <div className="w-fit max-w-[calc(100vw-7rem)] overflow-hidden rounded-2xl border border-plum/40 bg-card shadow-[0_16px_50px_rgba(42,42,46,0.28)]">
        {/* relative on the bar, not the card. Centering the close button against
            the card would drift it down the body every time this opened. */}
        <div className="relative">
          {/* No chevron. The whole bar is the toggle and always was, so the
              arrow was a second affordance for the click you already had. */}
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={isExpanded}
            aria-label={isExpanded ? widget.collapseLabel : widget.expandLabel}
            // pr-12 clears the close button, which floats over this row rather
            // than sitting in it — inside the row it would have been a button
            // nested in a button.
            className={`flex w-full items-center gap-3 bg-plum py-4 pl-5 text-left text-cream transition-colors duration-200 hover:bg-plum/90 ${
              onDismiss ? "pr-12" : "pr-5"
            }`}
          >
            {/* Decoration, so it goes before any word does. */}
            <span className="h-2 w-2 shrink-0 rounded-full bg-apricot" />
            {/* Wraps rather than truncates. It used to be one line at any cost,
                which at this size cost a phone the last word — "Make your money
                back ..." is not the offer. min-w-0 keeps the wrap inside the
                row. Desktop has the room and stays on one line regardless.
                text-base, not text-sm: this is the line the whole offer hangs
                on when the card is closed. */}
            <span className="min-w-0 text-base font-semibold">
              {widget.bar}
            </span>
          </button>
          {onDismiss ? (
            <button
              type="button"
              onClick={onDismiss}
              aria-label={widget.dismissLabel}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-cream transition-colors duration-200 hover:bg-cream/20"
            >
              <XMarkIcon className="h-4 w-4" />
            </button>
          ) : null}
        </div>

        <AnimatePresence initial={false}>
          {isExpanded ? (
            <motion.div
              key="body"
              initial={{ height: 0 }}
              animate={{ height: "auto" }}
              exit={{ height: 0 }}
              transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
              className="overflow-hidden"
            >
              {/* w-0 min-w-full: the card is sized by its own content now, and
                  the paragraph below is one long sentence — left to speak for
                  itself it would set a max-content width of several hundred
                  pixels and stretch the card every time it opened. A definite
                  width of 0 contributes nothing to that measurement; the
                  percentage min-width is resolved after, so the body still
                  fills the bar's width. */}
              <div className="w-0 min-w-full px-5 pb-5 pt-4">
                {/* Anonymous readers only: with a real countdown pinned above
                    the card, this would be the same claim twice and the vaguer
                    of the two. */}
                {!expiresAt ? (
                  <p className="mb-3">
                    <span className="inline-flex rounded-full bg-apricot/20 px-3 py-1 text-sm font-semibold text-apricot-deep">
                      {widget.limitedPill}
                    </span>
                  </p>
                ) : null}
                <p className="text-[0.9375rem] leading-relaxed text-ink/80">
                  {widget.body}
                </p>
                {onOpenPlans ? (
                  <button
                    type="button"
                    onClick={onOpenPlans}
                    className="mt-4 w-full rounded-lg bg-coal px-4 py-3 text-[0.9375rem] font-semibold text-cream transition-opacity duration-200 hover:opacity-90"
                  >
                    {widget.plansCta}
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={onDetails}
                  className={
                    onOpenPlans
                      ? "mt-2 w-full rounded-lg border border-ink/15 px-4 py-3 text-[0.9375rem] font-semibold text-ink transition-colors duration-200 hover:bg-ink/5"
                      : "mt-4 w-full rounded-lg bg-coal px-4 py-3 text-[0.9375rem] font-semibold text-cream transition-opacity duration-200 hover:opacity-90"
                  }
                >
                  {widget.cta}
                </button>
              </div>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
    </div>
  );
}
