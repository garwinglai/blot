"use client";

import { useCallback, useRef, useState } from "react";
import { ChatBubbleOvalLeftIcon, ChevronDownIcon } from "@heroicons/react/24/outline";
import { useClickOutside } from "@/hooks";
import { useCampaignChat } from "@/hooks/chat";
import { relativeTime } from "@/lib/utils/dateFormat";

/**
 * Jump back into a chat about this campaign, so the user continues a thread
 * instead of re-explaining the campaign to a fresh one.
 *
 * Explicit rather than automatic: opening a plan to read it is a browse, but
 * swapping the chat is a commit that drops whatever the user was mid-way
 * through. One chat opens on click; several list themselves, because picking
 * for the user would land them in a one-line alert thread as often as the real
 * conversation. Nothing renders when there's nothing to open.
 */
export default function HeaderChatLink({ campaignId }) {
  const { chats, openChat, activeConversationId } = useCampaignChat(campaignId);
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef(null);
  const close = useCallback(() => setIsOpen(false), []);
  useClickOutside(menuRef, close, isOpen);

  const openable = chats.filter((c) => c.id !== activeConversationId);
  if (openable.length === 0) return null;

  const single = openable.length === 1;

  return (
    <div className="relative shrink-0" ref={menuRef}>
      <button
        type="button"
        onClick={() => (single ? openChat(openable[0].id) : setIsOpen((v) => !v))}
        aria-haspopup={single ? undefined : "menu"}
        aria-expanded={single ? undefined : isOpen}
        className="inline-flex items-center gap-1.5 text-[12px] font-medium text-slate hover:text-ink border border-slate/25 hover:border-slate/40 rounded-lg px-3 py-2 transition-colors"
      >
        <ChatBubbleOvalLeftIcon className="w-3.5 h-3.5" />
        {single ? "Open linked chat" : `Open linked chat (${openable.length})`}
        {!single && (
          <ChevronDownIcon className={`w-3.5 h-3.5 transition-transform ${isOpen ? "rotate-180" : ""}`} />
        )}
      </button>

      {isOpen && !single && (
        <div
          role="menu"
          className="absolute right-0 top-full mt-1.5 w-72 max-h-80 overflow-y-auto bg-paper border border-slate/20 rounded-lg shadow-lg py-1 z-50"
        >
          {openable.map((chat) => (
            <button
              key={chat.id}
              type="button"
              role="menuitem"
              onClick={() => { openChat(chat.id); close(); }}
              className="w-full text-left px-3 py-2 hover:bg-slate/5 transition-colors"
            >
              <p className="text-[12px] text-ink truncate">{chat.title}</p>
              <p className="mt-0.5 text-[11px] text-slate/60">
                {chat.is_builder ? "Built this plan · " : ""}
                {relativeTime(chat.updated_at)} · {chat.message_count} message{chat.message_count === 1 ? "" : "s"}
              </p>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
