"use client";

export const SEMIANNUAL_LABEL = "Pay for 6 months at once";

/**
 * The monthly / bi-annual switch, one per plan card.
 *
 * It replaced a segmented control that sat above the cards and drove all of them
 * at once. Per card is the honest place for it: each card has its own Subscribe
 * button, so the term is part of that card's offer, not a page-wide mode.
 *
 * The LABEL NEVER CHANGES — it always names what turning it ON does, and the
 * state is carried by weight and colour alone (grey and quiet when off, full ink
 * when on). A label that swapped to "Billed monthly" would make the reader
 * re-read the same line on every flip to work out what they'd just picked.
 *
 * It names the ACTION ("Pay for 6 months at once") rather than the billing
 * cadence, because `terms` underneath already states the cadence with the amount
 * attached — "$299 every 6 months". Two lines saying "every 6 months" made the
 * reader check whether they were the same fact.
 *
 * ⚠️ THIS SWITCH IS NO LONGER ON THE LANDING PAGE. That section moved to a
 * segmented Monthly / Bi-annual control above the cards
 * (landing-v2/Pricing/IntervalToggle), because one term now drives both cards
 * and a per-card switch drawn twice for a single choice reads as two choices.
 * The remaining callers are the onboarding paywall and billing settings, where a
 * per-card switch is still the right shape — so the styling here is unchanged
 * from what those two have always shown.
 *
 * `terms` is passed on BOTH intervals and faded rather than unmounted, so the
 * block keeps its height and nothing below the switch jumps when it's flipped.
 *
 * It sits on its OWN line rather than to the right of the label. Beside the
 * label it fits a wide landing card and wraps on a narrow paywall one, and a
 * wrap that only happens on one of two side-by-side cards knocks them out of
 * alignment. A line of its own is the same height at every card width.
 */
export default function BillingIntervalSwitch({ value, onChange, terms = null, disabled = false }) {
  const on = value === "semiannual";

  return (
    <div>
      <div className="flex items-center gap-x-3">
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label={SEMIANNUAL_LABEL}
          disabled={disabled}
          onClick={() => onChange(on ? "monthly" : "semiannual")}
          // outline-none kills the browser's default ring on click; focus-visible
          // puts a deliberate one back for keyboard users.
          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full outline-none transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-plum disabled:cursor-not-allowed disabled:opacity-50 ${
            on ? "bg-plum" : "bg-silver/50"
          }`}
        >
          {/* Track is 2.75rem, knob 1.25rem, 0.125rem of inset each side — so the
              travel is exactly 1.375rem and the knob lands flush on both ends. */}
          <span
            className={`h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-200 ease-out motion-reduce:transition-none ${
              on ? "translate-x-[1.375rem]" : "translate-x-0.5"
            }`}
          />
        </button>

        <span
          className={`text-sm font-medium transition-colors duration-200 ${
            on ? "text-ink" : "text-slate"
          }`}
        >
          {SEMIANNUAL_LABEL}
        </span>
      </div>

      {terms ? (
        <p
          aria-hidden={!on}
          className={`mt-1 min-h-5 text-sm font-semibold text-plum transition-opacity duration-300 ${
            on ? "opacity-100" : "opacity-0"
          }`}
        >
          {terms}
        </p>
      ) : null}
    </div>
  );
}
