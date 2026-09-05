"use client";

import { useRail } from "./RailContext";

/**
 * One row of the rail: icon, then its name to the right of it.
 *
 * ⚠️ THE NAME IS ALWAYS IN THE DOM, ONLY ITS OPACITY MOVES. Mounting it on expand
 * would make every hover a layout pass over eleven rows, and unmounting it would
 * take it away from screen readers, which have no notion of the rail being hovered.
 * It is a flex child that truncates instead, so at the collapsed width there is
 * simply no room for it to occupy.
 *
 * Pass a glyph as `children` when the icon carries something extra (the bell's
 * unread badge, the usage gauge); otherwise pass the component as `icon`.
 */
export default function RailRow({
  icon: Icon,
  label,
  active,
  onClick,
  children,
  className = "",
  ...rest
}) {
  const { expanded } = useRail();

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      // The native tooltip is the only way a collapsed row names itself. It costs
      // nothing and it beats a hover chip that would need its own stacking rules.
      title={expanded ? undefined : label}
      className={`group relative flex w-full items-center gap-2.5 rounded-md px-[9px] py-1.5 text-left transition-colors ${
        active ? "bg-slate/10 text-ink" : "text-slate hover:bg-slate/5 hover:text-ink"
      } ${className}`}
      {...rest}
    >
      {active && (
        <span className="absolute left-0 top-1/2 h-4 w-0.5 -translate-y-1/2 rounded-r bg-plum" />
      )}
      <span className="grid h-[18px] w-[18px] shrink-0 place-items-center">
        {children ?? <Icon className="h-[18px] w-[18px]" />}
      </span>
      <span
        aria-hidden={!expanded}
        className={`min-w-0 flex-1 truncate text-[12px] font-medium leading-none transition-opacity duration-150 ${
          expanded ? "opacity-100" : "opacity-0"
        }`}
      >
        {label}
      </span>
    </button>
  );
}
