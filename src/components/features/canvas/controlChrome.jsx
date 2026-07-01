"use client";

/**
 * Shared chrome for the studio's left-side style sidebar. The toolbar shows a
 * clean vertical column of icons by default; hovering shows a tooltip, clicking
 * opens that one control in a flyout, and a bottom toggle expands every tool.
 */

// Fixed width keeps flyouts and the expanded panel identical, so they read flush.
export const SIDEBAR_W = "w-[200px]";

/** An icon-only button with a hover tooltip. Hidden tooltip while active. */
export function IconButton({ icon, label, active = false, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className={`group relative w-8 h-8 flex items-center justify-center rounded-md transition-colors ${
        active ? "bg-coal text-cream" : "text-slate hover:bg-slate/10"
      }`}
    >
      {icon}
      <span
        className={`pointer-events-none absolute left-full ml-2 px-2 py-1 rounded-md bg-coal text-cream text-[11px] whitespace-nowrap opacity-0 transition-opacity z-[60] ${
          active ? "" : "group-hover:opacity-100"
        }`}
      >
        {label}
      </span>
    </button>
  );
}

/** A labelled box that opens to the right of a clicked toolbar icon. */
export function Flyout({ label, children }) {
  return (
    <div className="absolute left-full top-0 ml-2 z-50 w-56 bg-paper border border-slate/15 rounded-lg shadow-lg p-3">
      <p className="text-[11px] font-medium text-slate/70 mb-2">{label}</p>
      {children}
    </div>
  );
}

const base = {
  viewBox: "0 0 16 16",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  className: "w-4 h-4",
};

export const FontIcon = () => <svg {...base}><path d="M4 4.5h8M8 4.5v7" /></svg>;
export const SizeIcon = () => <svg {...base}><path d="M8 3.5v9M6 5.7 8 3.5l2 2.2M6 10.3 8 12.5l2-2.2" /></svg>;
export const FormatIcon = () => <svg {...base}><path d="M4.5 12 8 4l3.5 8M6 9.2h4" /></svg>;
export const ColorIcon = () => <svg {...base}><path d="M8 3.2c2 2.4 3.5 4.1 3.5 5.9a3.5 3.5 0 0 1-7 0c0-1.8 1.5-3.5 3.5-5.9Z" /></svg>;
export const FillIcon = () => <svg {...base}><rect x="3" y="3" width="10" height="10" rx="2.5" fill="currentColor" stroke="none" /></svg>;
export const OpacityIcon = () => <svg {...base}><circle cx="8" cy="8" r="5" /><path d="M8 3a5 5 0 0 1 0 10Z" fill="currentColor" stroke="none" /></svg>;
export const BorderIcon = () => <svg {...base} strokeWidth={1.8}><rect x="3.2" y="3.2" width="9.6" height="9.6" rx="1.5" /></svg>;
export const RoundnessIcon = () => <svg {...base} strokeWidth={1.8}><path d="M3.5 12.5V8A4.5 4.5 0 0 1 8 3.5h4.5" /></svg>;
export const AlignIcon = () => <svg {...base}><path d="M2.5 4.5h11M2.5 8h7M2.5 11.5h11" /></svg>;
