"use client";

import SuggestivePrompts from "./SuggestivePrompts";

// New conversation now lives in the plus button beside the sidebar, and chat
// history in the clock button below it. This footer only carries the idle-state
// suggestive prompt cards.
export default function HomeFooter({
  onSelectPrompt = null,
  showSuggestivePrompts = true,
}) {
  if (!showSuggestivePrompts || !onSelectPrompt) return null;

  return (
    <div className="flex flex-col gap-3 min-w-0">
      <SuggestivePrompts onSelectPrompt={onSelectPrompt} />
    </div>
  );
}
