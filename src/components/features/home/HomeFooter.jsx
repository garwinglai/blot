"use client";

import SuggestivePrompts from "./SuggestivePrompts";

const GLASS_PILL_CLASS =
  "bg-paper/70 backdrop-blur-md border border-slate/20 shadow-sm rounded-full px-3.5 py-1.5 text-xs font-medium text-ink/70 hover:text-ink hover:bg-paper/90 transition-all duration-200 shrink-0";

export default function HomeFooter({
  hasActiveConversation,
  onNewChat,
  onSelectPrompt = null,
  showSuggestivePrompts = true,
}) {
  return (
    <div className="flex flex-col gap-3 min-w-0">
      {/* New conversation (right) — chat history lives in the button beside the sidebar */}
      {hasActiveConversation && (
        <div className="flex items-center justify-end gap-1.5">
          <button onClick={onNewChat} className={GLASS_PILL_CLASS}>
            New conversation
          </button>
        </div>
      )}

      {/* Prompt cards (below footer buttons, idle only) */}
      {showSuggestivePrompts && onSelectPrompt && (
        <SuggestivePrompts onSelectPrompt={onSelectPrompt} />
      )}
    </div>
  );
}
