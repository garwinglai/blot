"use client";

import { describeBudgetSchedule, raisedDailyCents } from "@/lib/ads/plan/budgetSchedules";

const INPUT = "w-full rounded-md border border-slate/25 bg-paper px-2.5 py-2 text-[13.5px] text-ink outline-none focus:border-plum focus:ring-1 focus:ring-plum/30";

/**
 * One booked window: when it runs and how much more Meta may spend while it does.
 *
 * ⚠️ THE ANSWER LINE IS THE POINT OF THE ROW. Three inputs saying "28 Nov", "2 Dec", "200"
 * do not tell anyone what their campaign will spend on Black Friday. The line underneath
 * does the arithmetic against the real daily budget, so the decision is made on the number
 * that matters rather than on the number Meta happens to store.
 */
export default function BudgetScheduleRow({ row, baseCents = 0, error = null, readOnly = false, onChange, onRemove }) {
  if (readOnly) {
    return (
      <div className="rounded-md border border-hairline bg-card/60 px-3 py-2 text-[12.5px] text-slate">
        {row.value_cents != null
          ? describeBudgetSchedule(row, baseCents)
          /* A period booked in Ads Manager can be a MULTIPLIER, which Blot does not write
             and cannot state in dollars without guessing its unit. Named, not invented. */
          : `${row.start_date} – ${row.end_date} · set in Ads Manager`}
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-hairline bg-card p-3">
      <div className="grid grid-cols-3 gap-2">
        <Field label="Starts">
          <input
            type="date"
            value={row.start_date || ""}
            onChange={(e) => onChange({ start_date: e.target.value })}
            className={INPUT}
          />
        </Field>
        <Field label="Ends">
          <input
            type="date"
            value={row.end_date || ""}
            min={row.start_date || undefined}
            onChange={(e) => onChange({ end_date: e.target.value })}
            className={INPUT}
          />
        </Field>
        <Field label="Add per day">
          <div className="relative">
            <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[13.5px] text-slate">$</span>
            <input
              type="text"
              inputMode="decimal"
              value={row.value_cents ? String(row.value_cents / 100) : ""}
              placeholder="0"
              onChange={(e) => onChange({ value_cents: Math.round(Number(e.target.value.replace(/[^0-9.]/g, "")) * 100) || 0 })}
              className={`${INPUT} pl-5 tabular-nums`}
            />
          </div>
        </Field>
      </div>

      <div className="mt-2 flex items-baseline justify-between gap-3">
        <span className={`text-[12px] ${error ? "text-apricot-deep" : "text-slate"}`}>
          {error || (baseCents > 0 && row.value_cents > 0
            ? `Spends up to ${money(raisedDailyCents(row, baseCents))} a day while it runs.`
            : "Set a budget on the campaign to see what this becomes.")}
        </span>
        <button
          type="button"
          onClick={onRemove}
          className="shrink-0 cursor-pointer text-[12px] text-slate transition hover:text-apricot-deep"
        >
          Remove
        </button>
      </div>
    </div>
  );
}

function Field({ label, children }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11.5px] text-slate">{label}</span>
      {children}
    </label>
  );
}

function money(cents) {
  const dollars = (Number(cents) || 0) / 100;
  return `$${dollars % 1 === 0 ? dollars.toLocaleString() : dollars.toFixed(2)}`;
}
