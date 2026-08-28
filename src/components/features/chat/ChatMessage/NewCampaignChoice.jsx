"use client";

/**
 * Two-button choice for "new campaign while a plan already exists".
 *
 * Surfaced deterministically by the route (runNewCampaignChoiceTrigger) when a
 * plan lives in this chat and the user asked for a new/separate campaign. The
 * choice is a real button click, not an LLM tool call:
 *   - Edit current plan  → continue in THIS chat (sends a normal edit message)
 *   - Start new campaign → open a fresh chat (each campaign in its own thread)
 *
 * The framing ("there's already a plan, want to edit or start new?") lives in
 * the assistant prose above — this renders only the actions, so the message
 * isn't said twice. Colors use plum + cream (fixed brand anchors) so the
 * buttons read correctly in both light and dark mode.
 */
export default function NewCampaignChoice({ onEditCurrent, onStartNew }) {
  return (
    <div className="mt-3 flex items-center gap-2">
      <button
        onClick={onEditCurrent}
        className="px-3.5 py-1.5 text-[13px] font-medium text-plum border border-plum/30 bg-plum/5 rounded-md hover:bg-plum/10 transition-colors"
      >
        Edit current plan
      </button>
      <button
        onClick={onStartNew}
        className="px-3.5 py-1.5 text-[13px] font-medium text-on-plum bg-plum rounded-md hover:bg-plum/90 transition-colors"
      >
        Start new campaign
      </button>
    </div>
  );
}
