"use client";

const OPTIONS = [
  { id: "monthly", label: "Monthly" },
  { id: "semiannual", label: "Bi-annual" },
];

/**
 * Monthly / bi-annual switch. Used by the landing pricing section and the billing
 * settings plan list, so both read identically.
 *
 * Two EQUAL halves (a 2-column grid), so the sliding pill is the same shape in
 * either position and travels exactly one cell. Labels are kept to one word each
 * for the same reason — a longer label would make the two halves uneven.
 *
 * The savings sits OUTSIDE the control, to its right. Inside, it would pad one
 * half wider than the other and break the even shape.
 *
 * `savingsPct` is the SMALLEST saving across plans, so the claim holds whichever
 * plan the user goes on to pick. Omit it where the surrounding cards already
 * state their own rate and saving — repeating it there is the same claim twice,
 * in a weaker form.
 */
export default function BillingIntervalToggle({ value, onChange, savingsPct = null }) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2">
      <div
        role="radiogroup"
        aria-label="Billing interval"
        className="relative grid grid-cols-2 rounded-full border border-ink/10 bg-white/60 p-1"
      >
        {/* The pill. Width is one cell exactly (half the padded box), so a 100%
            self-translation lands it flush on the second cell. */}
        <span
          aria-hidden="true"
          className="absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-full bg-coal transition-transform duration-300 ease-out motion-reduce:transition-none"
          style={{ transform: value === "semiannual" ? "translateX(100%)" : "translateX(0)" }}
        />
        {OPTIONS.map((opt) => {
          const active = value === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(opt.id)}
              // outline-none kills the browser's default ring on click; the
              // focus-visible ring puts a deliberate one back for keyboard users.
              className={`relative z-10 rounded-full px-5 py-1.5 text-sm font-medium outline-none transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-plum ${
                active ? "text-cream" : "text-slate hover:text-ink"
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {savingsPct ? (
        <span className="text-sm font-medium text-plum">more than {savingsPct}% off</span>
      ) : null}
    </div>
  );
}
