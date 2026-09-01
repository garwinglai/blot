"use client";

import { MIN_SEMIANNUAL_SAVINGS_PCT } from "@/lib/billing/creditConfig";

/**
 * The billing term, chosen once for the whole section.
 *
 * ⚠️ IT REPLACED A SWITCH DRAWN INSIDE EVERY CARD. That switch was per card and
 * page-wide at the same time: flipping either one flipped both, so a single
 * choice was drawn twice and a reader could reasonably think Light and Pro were
 * buyable on different terms. One control, above both cards, is what the state
 * was always doing.
 *
 * ⚠️ A SWITCH WITH THE TERMS EITHER SIDE, NOT A SEGMENTED CONTROL. Two pill tabs
 * were tried first and read as a filter — the same shape as the tab list higher
 * up the page, which changes what is DISPLAYED. This is a term you are choosing
 * to buy on, and a switch between two named states says that: one thing, in one
 * of two positions.
 *
 * ⚠️ ONE CONTROL, TWO LABELS, AND THE LABELS ARE NOT BUTTONS. Making "Monthly"
 * and "Bi-annual" clickable as well would put three controls in the tab order
 * for one boolean, and a screen reader would meet the same choice three times.
 * The switch carries the whole interaction and its aria-label names what turning
 * it on does; the flanking words are there to be read.
 *
 * ⚠️ THE SAVING IS DERIVED AND IT IS THE SMALLEST ACROSS PLANS. One control sits
 * over two cards that save 15% and 16%, so it has to state the figure true of
 * whichever card the reader picks. MIN_SEMIANNUAL_SAVINGS_PCT exists for exactly
 * this; typing "15%" here would go stale the first time a price moved and would
 * overstate the moment Light's discount narrowed.
 *
 * ⚠️ MOVED OUT OF landing-v2/Pricing INTO ui/ ON 2026-09-01, because the
 * trial-over modal needs the identical control. Someone whose trial just ended
 * is being asked the same question the pricing section asks, and answering it
 * with a different-looking control in a different place would read as a
 * different offer.
 *
 * ⚠️ THE TRACK GEOMETRY MATCHES ui/BillingIntervalSwitch EXACTLY. That switch is
 * still what the onboarding paywall and billing settings draw, and a visitor
 * meets both within a couple of clicks. Same track, same knob, same travel — only
 * the labelling differs, because there the term belongs to one card.
 */
export default function IntervalToggle({ value, onChange }) {
  const on = value === "semiannual";

  return (
    <div className="mt-6 flex items-center justify-center gap-3">
      {/* ⚠️ EQUAL FLEX HALVES, SO THE SWITCH ITSELF LANDS ON THE PAGE'S CENTRE
          LINE. Centring the row instead centres the row's total width, and the
          right label is far longer than "Monthly" — so the control drifted left
          of centre and read as misaligned against the heading stack above it.
          Each label takes half the remaining width and hugs the switch from its
          own side. */}
      <span
        className={`flex-1 text-right text-sm transition-colors duration-200 ${
          on ? "font-medium text-slate" : "font-semibold text-ink"
        }`}
      >
        Monthly
      </span>

      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label="Pay for 6 months at once"
        onClick={() => onChange(on ? "monthly" : "semiannual")}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full outline-none transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-plum ${
          on ? "bg-plum" : "bg-silver/50"
        }`}
      >
        {/* Track 2.75rem, knob 1.25rem, 0.125rem inset each side — travel is
            exactly 1.375rem so the knob lands flush at both ends. */}
        <span
          className={`h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-200 ease-out motion-reduce:transition-none ${
            on ? "translate-x-[1.375rem]" : "translate-x-0.5"
          }`}
        />
      </button>

      <span
        className={`flex-1 text-left text-sm transition-colors duration-200 ${
          on ? "font-semibold text-ink" : "font-medium text-slate"
        }`}
      >
        Bi-annual{" "}
        {/* Plum in both states: it is the reason to flip the switch, and greying
            it out while unselected hides the argument for selecting it. */}
        <span className="font-semibold text-plum">save {MIN_SEMIANNUAL_SAVINGS_PCT}%</span>
      </span>
    </div>
  );
}
