"use client";

import { CheckIcon } from "@heroicons/react/20/solid";

/**
 * One change in the plan-edit card: what it is on the left, from → to on the right.
 *
 * The indicator only appears when it says something: a checkbox when the row can be
 * dropped, a spinner while it applies, a check once it has. A lone pending change needs
 * none. `note` is the one line of why under a row (Blot's recommendations carry one), and
 * `swapLabel` offers Blot's value in place of the owner's.
 */
export default function DiffRow({
  status, label, fromDisplay, toDisplay, faded, indent = false,
  selectable = false, included = true, onToggle, disabledToggle = false,
  usingBlot = false, swapLabel, onToggleBlot, note = null, tag = null,
}) {
  const dim = faded || (selectable && !included);
  const indicator = selectable
    ? <Checkbox checked={included} onToggle={onToggle} disabled={disabledToggle} label={label} />
    : status === "spinning" || status === "done" ? <Indicator status={status} /> : null;
  return (
    <div className={`flex items-start gap-2.5 py-2 ${indent ? "pl-6" : ""} ${dim ? "opacity-50" : ""}`}>
      {indicator && <span className="mt-[3px] shrink-0">{indicator}</span>}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-[13px] leading-snug">
          <span className="text-slate">
            {label}
            {tag && <span className="ml-1.5 text-[11px] font-medium text-plum">{tag}</span>}
          </span>
          <span className="text-ink">
            {fromDisplay ? <><span className="text-slate">{fromDisplay}</span><span className="mx-1.5 text-slate/60">→</span></> : null}
            <span className="font-medium">{toDisplay}</span>
            {usingBlot && <span className="ml-1.5 text-[11px] font-medium text-plum">Blot&apos;s pick</span>}
          </span>
        </div>
        {note && <p className="mt-1 text-[12px] leading-snug text-slate">{note}</p>}
        {swapLabel && onToggleBlot && (
          <button type="button" onClick={onToggleBlot} className="mt-1 text-[12px] font-medium text-plum hover:underline underline-offset-2">
            {swapLabel}
          </button>
        )}
      </div>
    </div>
  );
}

function Checkbox({ checked, onToggle, disabled = false, label }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={disabled}
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      className={`flex h-4 w-4 items-center justify-center rounded-[4px] border transition-colors ${
        disabled ? "cursor-not-allowed" : "cursor-pointer"
      } ${checked ? "border-plum bg-plum text-on-plum" : "border-slate/40 bg-transparent hover:border-slate/70"}`}
    >
      {checked ? <CheckIcon className="h-3 w-3" /> : null}
    </button>
  );
}

function Indicator({ status }) {
  if (status === "spinning") {
    return <span className="block h-3.5 w-3.5 animate-spin rounded-full border-2 border-plum/25 border-t-plum" />;
  }
  return <CheckIcon aria-hidden="true" className="h-4 w-4 text-plum" />;
}
