"use client";

import { ChatBubbleOvalLeftIcon, ClockIcon } from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";

// Single glass panel in the left rail holding two stacked rows: a plus button
// that starts a fresh conversation (newChatSignal bridge) and a clock button
// that opens chat history (librarySignal bridge → HomeChatLibrary modal). The
// panel matches the sidebar's fixed width, with each row stacking its icon over
// a small, thin label — mirroring the SidebarButton layout.
export default function ChatRailPanel() {
  const { triggerNewChat, triggerLibrary } = useWorkspace();

  return (
    <div className="w-full shrink-0 flex flex-col bg-paper/70 backdrop-blur-md border border-slate/20 rounded-xl shadow-sm overflow-hidden">
      <RailRow icon={ChatBubbleOvalLeftIcon} label="New" onClick={triggerNewChat} />
      <RailRow icon={ClockIcon} label="History" onClick={triggerLibrary} />
    </div>
  );
}

function RailRow({ icon: Icon, label, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="w-full flex flex-col items-center gap-1 px-2 py-2.5 text-slate hover:text-ink hover:bg-paper/90 transition-colors duration-200"
    >
      <Icon className="w-[22px] h-[22px] shrink-0" />
      <span className="w-full text-center text-[11px] font-light leading-tight tracking-tight whitespace-nowrap">
        {label}
      </span>
    </button>
  );
}
