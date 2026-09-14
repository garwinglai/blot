"use client";

import { ArrowLeftIcon, ArrowRightIcon } from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { describePlace } from "@/lib/workspace/placeLabel";

/**
 * The lift, drawn twice — once per theme, by whichever means actually works
 * there. All figures below are ΔL* measured on this app's own tokens.
 *
 * ⚠️ Light mode leans on the shadow: the chip is `raised` (#FFFDFC) on `paper`
 * (#F4EDE4), a fill step of just 5.38, so a plain `shadow-sm` only darkens the
 * page by 4.18 — two faint edges over a wall of competitor ads. At 16% the
 * shadow moves the page 13.52, which is what actually lifts the circle off
 * the content.
 *
 * ⚠️ The shadow can't do that job in dark, the theme that ships: over dark
 * `paper` (#151419) even a 16% shadow only darkens by 1.41, no room left
 * underneath to cast into (same measurement that made WorkspaceShell's panel
 * edge a border rather than a shadow). So dark leans on the rim instead:
 * `silver` at 55% reads 15.21 against the chip's own fill (the honest
 * reference, since the rim sits on the chip's edge), 21.73 on hover.
 *
 * ⚠️ Opaque, not `bg-raised/90` + `backdrop-blur-sm`: a translucent fill over
 * a busy grid lets the ads underneath show through the button, the one thing
 * a control sitting on top of content must not do.
 *
 * ⚠️ No lift, scale or bounce on hover. The shadow deepening is the whole
 * feedback — an affordance hint is a fact rather than an event, so it doesn't
 * move, and moving a 32px target under the pointer as it arrives is worse
 * than decoration, it's a miss.
 */
const BUTTON =
  "flex items-center justify-center w-8 h-8 rounded-full bg-raised " +
  "border border-slate/25 text-slate " +
  "shadow-[0_2px_8px_rgba(0,0,0,0.16)] hover:shadow-[0_4px_14px_rgba(0,0,0,0.24)] " +
  "dark:border-silver/55 dark:hover:border-silver/80 " +
  "hover:text-ink transition-[color,border-color,box-shadow] duration-150";

/**
 * Back / forward for the workspace, as two circles floating at the bottom-left.
 *
 * ⚠️ Walks everything, not just the panel stack: a step is a place — which
 * chat, which panel, which sub-view, and the panel's own committed view — so
 * searching Competitor ads twice and clicking Back returns the owner to the
 * first search, and switching chats is a step like any other. The rules live
 * in lib/workspace/panelTrail; this is two buttons over them.
 *
 * Each stays for as long as its own stack has somewhere to go. Forward only
 * appears once the user has actually stepped back, and a fresh move clears it,
 * so it never offers a branch that's no longer reachable.
 *
 * ⚠️ Floats over the content rather than a labelled row across the panel's
 * full width, which would cost every panel height on the many screens where
 * the stack has nowhere to go. That's also why the icons are bare arrows in
 * circles with no words — small enough to sit over content without hiding it
 * — with the labels on aria-label / title, where a hover or a screen reader
 * looks.
 *
 * ⚠️ Lives in WorkspaceShell, not inside ContextPanel: a closed panel is
 * still a place and a chat switch is still a step, so the dock has to outlive
 * the panel closing or it would strand the owner with history they can see no
 * way to walk. It sits at the workspace container's bottom-left — the same
 * corner while a panel is open, since the panel starts at that container's
 * left edge — and stays put when the panel closes, where the chat column's
 * composer is centred (max-w-2xl) and leaves that corner clear.
 *
 * Painted `bg-raised` like every other floating surface, never `bg-paper` —
 * paper is the panel it sits on, and matching it would erase the lift.
 */
export default function PanelNavDock() {
  const { previousPlace, nextPlace, currentPlace, goBack, goForward } = useWorkspace();

  if (!previousPlace && !nextPlace) return null;

  const backLabel = describePlace(previousPlace, currentPlace);
  const forwardLabel = describePlace(nextPlace, currentPlace);

  return (
    // z-40 clears the panel column (z-30) and the welcome tour (z-20), and stays
    // under the rail (z-80) so an expanded rail covers it rather than the other
    // way round — the same order the panel itself sits in.
    <div className="absolute bottom-4 left-4 z-40 flex items-center gap-1.5">
      {previousPlace && (
        <button
          type="button"
          onClick={goBack}
          className={BUTTON}
          title={`Back to ${backLabel}`}
          aria-label={`Back to ${backLabel}`}
        >
          <ArrowLeftIcon className="w-4 h-4" />
        </button>
      )}
      {nextPlace && (
        <button
          type="button"
          onClick={goForward}
          className={BUTTON}
          title={`Forward to ${forwardLabel}`}
          aria-label={`Forward to ${forwardLabel}`}
        >
          <ArrowRightIcon className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}
