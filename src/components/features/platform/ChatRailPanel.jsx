"use client";

import { ChatBubbleOvalLeftIcon, ClockIcon } from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { RAIL_CARD } from "./railCard";

// Single glass panel in the left rail holding two stacked rows: a plus button
// that starts a fresh conversation (newChatSignal bridge) and a clock button
// that opens chat history (librarySignal bridge → HomeChatLibrary modal). The
// panel matches the sidebar's fixed width, with each row stacking its icon over
// a small, thin label — mirroring the SidebarButton layout. (Notifications live
// in the bottom-left dock with the note / bug buttons.)
export default function ChatRailPanel() {
  const { triggerNewChat, triggerLibrary } = useWorkspace();

  return (
    <div className={`w-full shrink-0 flex flex-col ${RAIL_CARD} py-1.5 px-1.5 overflow-visible`}>
      <div className="flex flex-col gap-0.5">
        <RailRow icon={ChatBubbleOvalLeftIcon} label="New" onClick={triggerNewChat} />
        <RailRow icon={ClockIcon} label="History" onClick={triggerLibrary} />
      </div>
    </div>
  );
}

function RailRow({ icon: Icon, label, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="relative flex flex-col items-center gap-1 w-full rounded-md px-0.5 py-1.5 text-sm text-slate transition-colors hover:text-ink"
    >
      <Icon className="w-5 h-5 shrink-0" />
      <span className="w-full text-center text-[10px] font-light leading-tight tracking-tight whitespace-nowrap">
        {label}
      </span>
    </button>
  );
}
