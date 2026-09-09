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
  /**
   * Held back by the welcome tutorial: dimmed, and it does not answer a click.
   *
   * ⚠️ NO LOCK GLYPH OF ITS OWN, DELIBERATELY. A padlock on every row turned the
   * nav into a wall of six identical warnings, which says less than one clear
   * statement does. The whole-nav overlay (TutorialRailLock) carries the message
   * while the rail itself is shut, and after that a dimmed unclickable row is
   * enough — by then the owner has been told what the gate is.
   *
   * ⚠️ IT IS DECORATION PLUS A CLICK GUARD, NOT THE LOCK. The lock is in
   * WorkspaceContext.applyPanel, which every route into a panel passes through.
   * This row cannot be the enforcement point because a deep link never touches
   * it — what it owes the owner is an honest picture of which doors are shut.
   */
  locked = false,
  /** Rendered inside the row's own stacking context, for the tutorial's glow. */
  overlay = null,
  ...rest
}) {
  const { expanded } = useRail();

  // ⚠️ `rounded-md` ON THE WRAPPER AS WELL AS ON THE BUTTON. The tutorial's glow
  // ring is absolutely positioned against this box and takes
  // `border-radius: inherit`, so without a radius on the POSITIONED PARENT it
  // paints a sharp-cornered rectangle behind a rounded row.
  return (
    <div className="relative rounded-md">
      {overlay}
      <button
        type="button"
        onClick={locked ? undefined : onClick}
        aria-label={label}
        aria-disabled={locked || undefined}
        // The native tooltip is the only way a collapsed row names itself. It costs
        // nothing and it beats a hover chip that would need its own stacking rules.
        // Locked rows say WHY rather than just naming a place that will not open.
        title={locked ? `${label} unlocks in the welcome tutorial` : expanded ? undefined : label}
        className={`group relative flex w-full items-center gap-2.5 rounded-md px-[9px] py-1.5 text-left transition-colors ${
          locked
            ? "cursor-not-allowed text-slate/40"
            : active
              ? "bg-slate/10 text-ink"
              : "text-slate hover:bg-slate/5 hover:text-ink"
        } ${className}`}
        {...rest}
      >
        {active && !locked && (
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
    </div>
  );
}
