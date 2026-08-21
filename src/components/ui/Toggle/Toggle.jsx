"use client";

/**
 * Toggle — a small accessible on/off switch. Apricot when on, neutral track when off.
 * Controlled: pass `checked` and an `onChange(next)` handler.
 *
 * `busy` is for a switch whose change has to travel somewhere before it is real.
 * It shows the position that was asked for, pulses the knob so the wait is
 * visible, and refuses further clicks until the answer lands. Without it the
 * switch either sits dead on click (reads as broken) or reports a change that
 * has not happened yet (reads as a lie).
 */
export default function Toggle({ checked = false, onChange, disabled = false, busy = false, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-busy={busy || undefined}
      aria-label={label}
      title={label}
      disabled={disabled || busy}
      onClick={() => onChange?.(!checked)}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors disabled:cursor-not-allowed ${
        busy ? "opacity-70" : "disabled:opacity-50"
      } ${checked ? "bg-apricot" : "bg-coal/15"}`}
    >
      <span
        className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
          checked ? "translate-x-4" : "translate-x-0.5"
        } ${busy ? "animate-pulse" : ""}`}
      />
    </button>
  );
}
