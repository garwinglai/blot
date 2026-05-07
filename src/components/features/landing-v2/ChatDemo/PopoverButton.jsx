"use client";

import Popover from "./Popover";

export default function PopoverButton({
  type,
  icon,
  label,
  iconPosition = "left",
  activePopover,
  onToggle,
}) {
  const isActive = activePopover === type;

  return (
    <div className="relative">
      <button
        onClick={() => onToggle(type)}
        className="flex items-center gap-2 px-3 py-1.5 rounded-md border border-silver text-silver text-sm transition-colors hover:border-paper hover:text-paper"
        aria-label={label}
      >
        {iconPosition === "left" && <span>{icon}</span>}
        <span className="hidden sm:inline">{label}</span>
        {iconPosition === "right" && icon}
      </button>
      {isActive && <Popover type={type} />}
    </div>
  );
}
