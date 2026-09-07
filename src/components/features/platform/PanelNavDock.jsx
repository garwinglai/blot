"use client";

import { ArrowLeftIcon, ArrowRightIcon } from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { describePlace } from "@/lib/workspace/placeLabel";

/**
 * The lift, drawn twice — once per theme, by whichever means actually works
 * there. All figures below are ΔL* measured on this app's own tokens.
 *
 * ⚠️ LIGHT MODE WAS THE WEAK ONE, WHICH IS THE OPPOSITE OF WHAT YOU WOULD GUESS.
 * The chip is `raised` (#FFFDFC) on `paper` (#F4EDE4): a fill step of just 5.38,
 * under a `shadow-sm` that is black at 5% and darkens the page by 4.18. Two
 * faint edges stacked, over a wall of competitor ads — that is a control you
 * have to go looking for. The shadow here is the whole fix: at 16% it moves the
 * page 13.52, and the circle finally sits ON the content instead of in it.
 *
 * ⚠️ AND THE SHADOW CANNOT DO THAT JOB IN DARK, WHICH IS THE THEME THAT SHIPS.
 * Over dark `paper` (#151419) black at 5% is 0.46 and even at 16% only 1.41 —
 * there is no room left underneath to cast into. Same measurement that made
 * WorkspaceShell's panel edge a border rather than a shadow.
 *
 * ⚠️ SO DARK LEANS ON THE RIM — AND IT WAS NOT BROKEN, ONLY QUIET. Measured
 * against the fill it outlines rather than the ground behind it (the rim sits on
 * the chip's edge, so the fill is the honest reference), the old `slate/20` was
 * already 10.10. `silver` is the borders token and at 55% it reads 15.21, with
 * hover at 21.73. A strengthening, not a rescue — worth stating plainly so
 * nobody later "fixes" a dark rim that was fine and lands somewhere garish.
 *
 * ⚠️ AND IT IS OPAQUE NOW, NOT `bg-raised/90` + `backdrop-blur-sm`. Ninety
 * percent over a busy grid let the ads underneath show through the button, which
 * is the one thing a control sitting on top of content must not do. With a solid
 * fill the blur is compositing work behind something nothing can be seen
 * through, so it went with it — one class fewer and a chip that reads at a
 * glance.
 *
 * ⚠️ NO LIFT, SCALE OR BOUNCE ON HOVER. The shadow deepening is the whole
 * feedback. An affordance hint is a fact rather than an event, so it does not
 * move — and moving a 32px target under the pointer as it arrives is worse than
 * decoration, it is a miss.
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
 * ⚠️ IT WALKS EVERYTHING NOW, NOT THE PANEL STACK. A step is a PLACE — which
 * chat, which panel, which sub-view, and the panel's own committed view — so
 * searching Competitor ads twice and clicking Back returns the owner to the
 * first search, and switching chats is a step like any other. The rules live in
 * lib/workspace/panelTrail; this is two buttons over them.
 *
 * Each stays for as long as its own stack has somewhere to go. Forward only
 * appears once the user has actually stepped back, and a fresh move clears it,
 * so it never offers a branch that's no longer reachable.
 *
 * ⚠️ IT USED TO BE A LABELLED ROW AT THE TOP OF THE PANEL (PanelBackBar), which
 * cost every panel a 28px strip across its full width — on the nine screens in
 * ten where the stack has nowhere to go, an empty strip. This floats over the
 * content instead and costs nothing. That is also why the icons are arrows in
 * circles with no words — a floating control has to be small enough to sit over
 * content without hiding it, and the labels live on aria-label / title, which is
 * where a hover or a screen reader looks.
 *
 * ⚠️ AND IT LIVES IN WorkspaceShell NOW, NOT INSIDE ContextPanel. It was
 * `absolute` within the panel's content box, which was right while the trail was
 * the panel stack: no panel, no stack, nothing to draw. Now that a closed panel
 * is a place and a chat switch is a step, a dock that disappeared with the panel
 * would strand the owner with history they could see no way to walk. It sits at
 * the workspace container's bottom-left instead — the SAME corner while a panel
 * is open, since the panel starts at that container's left edge — and stays put
 * when the panel closes, where the chat column's composer is centred (max-w-2xl)
 * and leaves that corner clear.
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
