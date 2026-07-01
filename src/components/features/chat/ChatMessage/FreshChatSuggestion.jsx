"use client";

import { useState } from "react";

// Soft, dismissable nudge shown when a chat has spanned several campaigns and grown long. Starting
// fresh loses the conversational back-and-forth but NO analytical continuity — the campaign's read,
// plan, and ledger are persisted, so the new chat is grounded the moment it opens. Never a block.
export default function FreshChatSuggestion({ nudge, onStartNew }) {
  const [dismissed, setDismissed] = useState(false);
  if (dismissed || !nudge) return null;
  const focus = nudge.campaign_label ? `"${nudge.campaign_label}"` : "this campaign";

  return (
    <div className="mt-3 flex flex-col gap-2.5 p-3 rounded-lg border border-plum/20 bg-plum/5">
      <div className="text-sm text-ink/80">
        This chat has covered {nudge.campaign_count} campaigns and is getting long. Want a fresh chat
        focused on {focus}? I&apos;ll bring its full analysis over.
      </div>
      <div className="flex items-center gap-2">
        <button
          onClick={() => onStartNew?.(nudge.campaign_id)}
          className="shrink-0 px-3 py-1.5 text-xs font-medium text-cream bg-coal rounded-md hover:bg-coal/80 transition-colors"
        >
          Start fresh chat
        </button>
        <button
          onClick={() => setDismissed(true)}
          className="shrink-0 px-3 py-1.5 text-xs font-medium text-ink/60 hover:text-ink/90 transition-colors"
        >
          Keep going
        </button>
      </div>
    </div>
  );
}
