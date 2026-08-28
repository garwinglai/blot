"use client";

export default function SidebarButton({ icon: Icon, label, ariaLabel, active, onClick, disabled, compact }) {
  // The rail is a fixed narrow width, so every item stacks the icon over a
  // small, thin label. The label stays on one line (the rail is sized to fit
  // the longest title) so it never truncates.
  // `compact` is for the labelless expand toggle — a bare arrow doesn't need
  // the same vertical room as an icon carrying a title under it.
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel || label}
      className={`relative flex flex-col items-center gap-1 w-full rounded-md px-0.5 text-sm transition-colors ${
        compact ? "py-0.5" : "py-1.5"
      } ${active ? "text-plum font-semibold" : "text-slate hover:text-ink"} ${
        disabled ? "opacity-40 pointer-events-none" : ""
      }`}
    >
      {active && (
        <span className="absolute left-0 top-1/2 -translate-y-1/2 w-0.5 h-3 rounded-r bg-plum" />
      )}
      <Icon className={`shrink-0 ${compact ? "w-4 h-4" : "w-5 h-5"}`} />
      {label ? (
        <span className="w-full text-center text-[10px] font-light leading-tight tracking-tight whitespace-nowrap">
          {label}
        </span>
      ) : null}
    </button>
  );
}
