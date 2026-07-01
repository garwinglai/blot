"use client";

export default function SidebarButton({ icon: Icon, label, active, onClick, disabled }) {
  // The rail is a fixed narrow width, so every item stacks the icon over a
  // small, thin label. The label stays on one line (the rail is sized to fit
  // the longest title) so it never truncates.
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`relative flex flex-col items-center gap-0.5 w-full rounded-md px-0.5 py-1 text-sm transition-colors ${
        active ? "nav-glow-text" : "text-slate hover:text-ink"
      } ${disabled ? "opacity-40 pointer-events-none" : ""}`}
    >
      {active && (
        <span className="absolute left-0 top-1/2 -translate-y-1/2 w-0.5 h-3 rounded-r nav-glow-dot" />
      )}
      <Icon className="w-[18px] h-[18px] shrink-0" />
      <span className="w-full text-center text-[10px] font-light leading-tight tracking-tight whitespace-nowrap">
        {label}
      </span>
    </button>
  );
}
