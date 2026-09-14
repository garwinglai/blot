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
 * ⚠️ It does not mark a panel step done. TutorialPanelWatcher does, by watching
 * which panel is open, so the rail and this row count the same way.
 *
 * A row with no panel marks itself on click. Touch screens have no hover, so
 * this is the only way to pass a hover step there.
 */
/**
 * @param {boolean} [busy] a check is running right now against what this row is
 *   waiting for. Only the signal-driven row passes it.
 */
export default function TutorialTaskRow({ task, label, feature, panelData, done: doneOverride, busy = false }) {
  const { progress, markDone } = useTutorial();
  const { openPanel } = useWorkspace();
  /**
   * ⚠️ An override, because the product-details row ticks on evidence in
   * `signals` (a product with margin and type), not on `progress.done`.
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
        {/* The spinner takes the checkbox's place, where the owner looks to see
            whether it counted. */}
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
        {/* "Checking" replaces the arrow, so the row does not invite a second
            click while the check runs. */}
        {!done && (busy
          ? <span className="shrink-0 text-[12px] text-slate">Checking</span>
          : <ArrowRightIcon className="h-3.5 w-3.5 shrink-0 text-slate" />)}
      </button>
    </div>
  );
}
