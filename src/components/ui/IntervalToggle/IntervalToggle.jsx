"use client";

import { MIN_SEMIANNUAL_SAVINGS_PCT } from "@/lib/billing/creditConfig";

/**
 * The billing term, chosen once for a whole section of cards, so flipping it
 * cannot make it look like each card is buyable on a different term. Shared by
 * the pricing section and the trial-over modal, since both ask the same
 * question and should look like the same offer.
 *
 * A switch with the terms either side, not a segmented control, since a
 * segmented control reads as a filter (what is displayed) rather than a term
 * you are choosing to buy on.
 *
 * ⚠️ One control, two labels, and the labels are not buttons. Making "Monthly"
 * and "Bi-annual" clickable too would put three controls in the tab order for
 * one boolean. The switch carries the whole interaction; the flanking words are
 * there to be read.
 *
 * ⚠️ The saving is derived and is the smallest across plans, since one control
 * sits over cards that can save different amounts. MIN_SEMIANNUAL_SAVINGS_PCT
 * exists so this never overstates the smaller discount.
 *
 * The track geometry matches ui/BillingIntervalSwitch exactly (same track,
 * knob and travel), since a visitor can meet both within a couple of clicks.
 */
export default function IntervalToggle({ value, onChange }) {
  const on = value === "semiannual";

  return (
    <div className="mt-6 flex items-center justify-center gap-3">
      {/* ⚠️ Equal flex halves, so the switch itself lands on the page's centre
          line. Centring the row instead centres the row's total width, and the
          right label is longer than "Monthly", which would drift the control
          left of centre. Each label takes half the remaining width and hugs
          the switch from its own side. */}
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
