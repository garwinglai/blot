"use client";

import Link from "next/link";

import { useWorkspace } from "@/contexts/WorkspaceContext";
import { NotificationBell } from "@/components/features/platform/NotificationBell";
import ChatContextChip from "./ChatContextChip";

export default function TopBar() {
  const { activePanel } = useWorkspace();

  const handleSettingsClick = () => {
    try {
      if (activePanel) {
        sessionStorage.setItem("blot-panel-state", JSON.stringify({ activePanel }));
      } else {
        sessionStorage.removeItem("blot-panel-state");
      }
    } catch (_) {}
  };

  return (
    <div className="relative z-30 flex items-center px-5 pt-2 pb-0.5">
      {/* Logo lives in the layout, pinned to the screen's left edge. This empty
          spacer keeps the center chip balanced against the right controls. */}
      <div className="flex-1 flex items-center" />
      <div className="flex-1 flex justify-center">
        <ChatContextChip />
      </div>
      <div className="flex-1 flex items-center justify-end gap-2">
        <NotificationBell />
        <Link
          href="/settings"
          onClick={handleSettingsClick}
          prefetch
          className="p-1.5 rounded-lg text-ink/70 hover:text-ink/50 active:text-ink/40 transition-colors"
        >
          <span className="text-sm">Settings</span>
        </Link>
      </div>
    </div>
  );
}
