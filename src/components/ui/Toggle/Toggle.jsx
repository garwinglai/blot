"use client";

/**
 * Toggle — a small accessible on/off switch. Plum when on, neutral track when off.
 * Controlled: pass `checked` and an `onChange(next)` handler.
 *
 * `busy` is for a switch whose change has to travel somewhere before it is real.
 * It shows the position that was asked for, pulses the knob so the wait is
 * visible, and refuses further clicks until the answer lands. Without it the
 * switch either sits dead on click (reads as broken) or reports a change that
 * has not happened yet (reads as a lie).
 */
// `sm` exists for tables, where a switch sits in every row and the default size
// makes the column it lives in wider than the fact it carries. Standalone
// switches in settings and modals keep the larger target.
const SIZES = {
  md: { track: "h-5 w-9", knob: "h-4 w-4", on: "translate-x-4", off: "translate-x-0.5" },
  sm: { track: "h-4 w-7", knob: "h-3 w-3", on: "translate-x-[14px]", off: "translate-x-0.5" },
};

export default function Toggle({ checked = false, onChange, disabled = false, busy = false, size = "md", label }) {
  const dims = SIZES[size] || SIZES.md;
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
      className={`relative inline-flex ${dims.track} shrink-0 items-center rounded-full transition-colors disabled:cursor-not-allowed ${
        busy ? "opacity-70" : "disabled:opacity-50"
      } ${checked ? "bg-plum" : "bg-coal/15"}`}
    >
      <span
        className={`inline-block ${dims.knob} rounded-full bg-white shadow-sm transition-transform ${
          checked ? dims.on : dims.off
        } ${busy ? "animate-pulse" : ""}`}
      />
    </button>
  );
}
