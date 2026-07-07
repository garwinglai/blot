"use client";

import { useState, useEffect, useRef } from "react";
import Link, { useLinkStatus } from "next/link";

import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useGettingStarted } from "@/hooks/getting-started";
import { GettingStartedChecklist } from "@/components/features/home/GettingStartedChecklist";
import { NotificationBell } from "@/components/features/platform/NotificationBell";
import ChatContextChip from "./ChatContextChip";

function GettingStarted() {
  const { checklist, isChecklistVisible, dismissChecklist, markItemComplete } = useGettingStarted();
  const { activePanel } = useWorkspace();
  const [isCelebrating, setIsCelebrating] = useState(false);

  // Auto-mark "Review brand kit" when user visits brandkit panel
  const brandKitMarkedRef = useRef(false);
  useEffect(() => {
    if (activePanel === "brandkit" && isChecklistVisible && !checklist?.items?.brand_kit_reviewed && !brandKitMarkedRef.current) {
      brandKitMarkedRef.current = true;
      markItemComplete("brand_kit_reviewed");
    }
  }, [activePanel, isChecklistVisible, checklist?.items?.brand_kit_reviewed, markItemComplete]);

  if (!isChecklistVisible && !isCelebrating) return null;

  return (
    <GettingStartedChecklist
      checklist={checklist}
      onDismiss={dismissChecklist}
      onMarkComplete={markItemComplete}
      onCelebrationStart={() => setIsCelebrating(true)}
      onCelebrationEnd={() => setIsCelebrating(false)}
    />
  );
}

// Renders inside the Settings <Link> so it can read the navigation status.
// React runs Link navigations as a transition, which keeps the old screen
// painted until the route is ready — without this the click feels dead.
// `pending` flips true the instant navigation starts, giving immediate feedback.
function SettingsLabel() {
  const { pending } = useLinkStatus();
  return (
    <span className="flex items-center gap-1.5 text-sm">
      <span>Settings</span>
      {pending && (
        <span className="h-3 w-3 rounded-full border-2 border-ink/30 border-t-transparent animate-spin" />
      )}
    </span>
  );
}

// Same pending-spinner treatment as SettingsLabel so the Docs link feels
// responsive the instant it's clicked, rather than dead until the route loads.
function DocsLabel() {
  const { pending } = useLinkStatus();
  return (
    <span className="flex items-center gap-1.5 text-sm">
      <span>Docs</span>
      {pending && (
        <span className="h-3 w-3 rounded-full border-2 border-ink/30 border-t-transparent animate-spin" />
      )}
    </span>
  );
}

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
        <GettingStarted />
        <NotificationBell />
        <Link
          href="/settings"
          onClick={handleSettingsClick}
          prefetch
          className="p-1.5 rounded-lg text-ink/70 hover:text-ink/50 active:text-ink/40 transition-colors"
        >
          <SettingsLabel />
        </Link>
        <Link
          href="/documentation"
          prefetch
          className="p-1.5 rounded-lg text-ink/70 hover:text-ink/50 active:text-ink/40 transition-colors"
        >
          <DocsLabel />
        </Link>
      </div>
    </div>
  );
}
