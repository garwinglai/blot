"use client";

import { ClockIcon } from "@heroicons/react/24/outline";
import SuggestivePrompts from "./SuggestivePrompts";

const GLASS_PILL_CLASS =
  "bg-paper/70 backdrop-blur-md border border-slate/20 shadow-sm rounded-full px-3.5 py-1.5 text-xs font-medium text-ink/70 hover:text-ink hover:bg-paper/90 transition-all duration-200 shrink-0";

export default function HomeFooter({
  hasActiveConversation,
  conversations,
  onToggleLibrary,
  onNewChat,
  onSelectPrompt = null,
  showSuggestivePrompts = true,
}) {
  return (
    <div className="flex flex-col gap-3 min-w-0">
      {/* Previous (left) / New conversation (right) */}
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5">
          {conversations.length > 0 && (
            <button onClick={onToggleLibrary} className={`${GLASS_PILL_CLASS} flex items-center gap-1.5`}>
              <ClockIcon className="w-3.5 h-3.5" />
              <span>Previous</span>
            </button>
          )}
        </div>
        {hasActiveConversation && (
          <button onClick={onNewChat} className={GLASS_PILL_CLASS}>
            New conversation
          </button>
        )}
      </div>

      {/* Prompt cards (below footer buttons, idle only) */}
      {showSuggestivePrompts && onSelectPrompt && (
        <SuggestivePrompts onSelectPrompt={onSelectPrompt} />
      )}
    </div>
  );
}
