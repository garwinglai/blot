"use client";

import { CheckCircleIcon } from "@heroicons/react/24/solid";
import { ArrowRightIcon } from "@heroicons/react/24/outline";
import { useTutorial } from "@/contexts/TutorialContext";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import TutorialGlow from "./TutorialGlow";

/**
 * One checkable row inside a tutorial step. Clicking it opens the panel the step
 * is about, which is also what ticks it.
 *
 * ⚠️ IT DOES NOT MARK THE STEP DONE, AND THAT IS DELIBERATE. TutorialPanelWatcher
 * does, by watching which panel is actually open — because the rail is the other
 * door to every one of these steps and it is the door the walkthrough is
 * teaching. Ticking here as well would be the same rule written twice, and the
 * copy that drifted would be the one nobody was looking at.
 *
 * ⚠️ A STEP WITH NO PANEL MARKS ITSELF, AND FOR THE RAIL HOVER THAT IS AN
 * ACCESSIBILITY DOOR RATHER THAN A SHORTCUT. There is no hover on a touch
 * screen, so "put your mouse over the menu" is an instruction a tablet cannot
 * follow — without this row the walkthrough would be unpassable on one. The rail
 * still ticks the step when it is actually opened, so a pointer user never needs
 * this.
 */
/**
 * @param {boolean} [busy] a check is running RIGHT NOW against what this row is
 *   waiting for. Only the signal-driven row passes it: every other row ticks off
 *   a click it already saw, so there is never a moment where it knows less than
 *   the owner does.
 */
export default function TutorialTaskRow({ task, label, feature, panelData, done: doneOverride, busy = false }) {
  const { progress, markDone } = useTutorial();
  const { openPanel } = useWorkspace();
  /**
   * ⚠️ AN OVERRIDE, BECAUSE ONE ROW IS ANSWERED BY EVIDENCE RATHER THAN BY A
   * RECORDED CLICK. The product-details row ticks when a product actually carries
   * a margin and a type, which lives in `signals`, not in `progress.done` — so
   * reading only the latter would leave it unticked while the walkthrough had
   * already moved past it.
   */
  const done = doneOverride ?? Boolean(progress?.done?.[task]);

  const handleClick = () => {
    if (feature) openPanel(feature, panelData);
    // A row with no panel is its own evidence — the rail hover. Everything else
    // is marked by what it opens or by a signal, never by this click.
    else if (doneOverride === undefined) markDone(task);
  };

  // rounded-lg matches the button below it — the glow ring inherits its radius
  // from this box. See RailRow for the same note.
  return (
    <div className="relative rounded-lg">
      <TutorialGlow feature={done ? null : feature} />
      <button
        type="button"
        onClick={handleClick}
        aria-pressed={done}
        className={`relative w-full flex items-center gap-2.5 rounded-lg border px-3 py-2.5 text-left transition-colors ${
          done
            ? "border-plum/30 bg-plum/5 text-slate"
            : "border-slate/25 bg-raised text-ink hover:border-plum/50"
        }`}
      >
        {/* ⚠️ THE SPINNER TAKES THE CHECKBOX'S PLACE, NOT A SLOT BESIDE IT. The
            question the owner is asking is "did that count?", and the checkbox is
            where they are already looking for the answer. */}
        {done ? (
          <CheckCircleIcon className="h-4.5 w-4.5 shrink-0 text-plum" />
        ) : busy ? (
          <span className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-slate/25 border-t-plum" />
        ) : (
          <span className="h-4 w-4 shrink-0 rounded-full border border-slate/40" />
        )}
        <span className={`flex-1 text-[13px] ${done ? "line-through decoration-slate/40" : "font-medium"}`}>
          {label}
        </span>
        {/* ⚠️ "Checking" REPLACES THE ARROW, BECAUSE THE ARROW IS AN INVITATION.
            Pointing somewhere they have just been, while we work out whether they
            finished, is the row asking them to do it again. */}
        {!done && (busy
          ? <span className="shrink-0 text-[12px] text-slate">Checking</span>
          : <ArrowRightIcon className="h-3.5 w-3.5 shrink-0 text-slate" />)}
      </button>
    </div>
  );
}
