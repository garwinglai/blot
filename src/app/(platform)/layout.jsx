"use client";

import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { FeedbackWidget } from "@/components/features/feedback";
import { SessionWatcher } from "@/components/features/auth";
import { WorkspaceProvider, useWorkspace } from "@/contexts/WorkspaceContext";
import { CanvasProvider } from "@/contexts/CanvasContext";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { useOnboarding } from "@/hooks";
import { useGettingStarted } from "@/hooks/getting-started";
import { GettingStartedChecklist } from "@/components/features/home/GettingStartedChecklist";
import { ChallengeWidget } from "@/components/features/landing-v2/Challenge";
import ChallengeDock from "@/components/features/platform/ChallengeDock";
import AppSidebar from "@/components/features/platform/AppSidebar";
import ChatRailPanel from "@/components/features/platform/ChatRailPanel";
import WorkspaceShell from "@/components/features/platform/WorkspaceShell";
import CanvasModal from "@/components/features/platform/CanvasModal";
import AdminViewBar from "@/components/features/platform/AdminViewBar";
import SidebarLogo from "./SidebarLogo";
import BetaBadge from "./BetaBadge";
import ResetWelcomeButton from "./ResetWelcomeButton";

// Runs from the SSR'd HTML before the platform paints, so dark mode never
// flashes light first. Only platform routes render this layout, so the public
// marketing pages stay light regardless of the saved preference. Light is the
// default: only a stored "dark" (the user toggled it) goes dark, never the OS
// preference. Must stay in sync with readPreferredDark in ThemeContext.
const themeScript = `(function(){try{if(localStorage.getItem('blot-theme')==='dark')document.documentElement.classList.add('dark');}catch(e){}})();`;

function PaperTexture() {
  return (
    <div
      className="fixed inset-0 pointer-events-none opacity-[0.15] z-40"
      style={{
        backgroundImage: "url(/textures/grain.svg)",
        backgroundRepeat: "repeat",
        backgroundSize: "200px 200px",
        mixBlendMode: "overlay",
      }}
    />
  );
}

// Floating onboarding checklist. Lived in the old top bar; now anchored to the
// top-right corner of the screen as an overlay so the workspace columns run
// clean to the top edge. Auto-marks "Review brand kit" when the brand kit panel
// opens, same as before.
function GettingStartedFloat() {
  const { checklist, isChecklistVisible, dismissChecklist, markItemComplete } = useGettingStarted();
  const { activePanel, welcomeActive } = useWorkspace();
  const [isCelebrating, setIsCelebrating] = useState(false);

  const brandKitMarkedRef = useRef(false);
  useEffect(() => {
    if (activePanel === "brandkit" && isChecklistVisible && !checklist?.items?.brand_kit_reviewed && !brandKitMarkedRef.current) {
      brandKitMarkedRef.current = true;
      markItemComplete("brand_kit_reviewed");
    }
  }, [activePanel, isChecklistVisible, checklist?.items?.brand_kit_reviewed, markItemComplete]);

  // The welcome tour holds the checklist on the first visit after onboarding.
  // Suppress the pill until the user leaves it, at which point the tour scales
  // into this corner and hands over.
  if (welcomeActive) return null;
  if (!isChecklistVisible && !isCelebrating) return null;

  return (
    <div className="absolute top-3 right-4 z-30">
      <GettingStartedChecklist
        checklist={checklist}
        onDismiss={dismissChecklist}
        onMarkComplete={markItemComplete}
        onCelebrationStart={() => setIsCelebrating(true)}
        onCelebrationEnd={() => setIsCelebrating(false)}
      />
    </div>
  );
}

function OnboardingGuard({ children }) {
  const router = useRouter();
  const pathname = usePathname();
  const { completed, loading } = useOnboarding();
  const syncedRef = useRef(false);

  const isOnboarding = pathname.startsWith("/onboarding");
  const isSettings = pathname.startsWith("/settings");

  useEffect(() => {
    if (loading) return;
    if (!completed && !isOnboarding && !isSettings) {
      router.replace("/onboarding");
    }
    // Silently refresh Shopify data if stale (>24h) — once per session
    if (completed && !syncedRef.current) {
      syncedRef.current = true;
      fetch("/api/shopify/sync", { method: "POST" }).catch(() => {});
    }
  }, [completed, loading, isOnboarding, isSettings, router]);

  if (loading) return null;
  if (!completed && !isOnboarding && !isSettings) return null;

  return children;
}

export default function PlatformLayout({ children }) {
  const pathname = usePathname();
  const isOnboarding = pathname.startsWith("/onboarding");
  // Temporary preview route for the Phase 5 plan-brief redesign. Renders
  // children directly, bypassing WorkspaceShell. Delete this branch (and the
  // /design-preview folder) once the redesign lands.
  const isDesignPreview = pathname.startsWith("/design-preview");

  // Onboarding: minimal layout — no sidebar, no TopBar, no providers
  if (isOnboarding) {
    return (
      <ThemeProvider>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <SessionWatcher />
        <div className="bg-paper h-screen overflow-y-auto relative flex flex-col">
          <PaperTexture />
          <div className="relative z-10 flex-1 flex items-center justify-center">
            {children}
          </div>
          {/* The money-back offer rides along through every onboarding step and
              holds the rules the paywall at the end points at. */}
          <ChallengeWidget />
          {/* Renders only for an admin viewing this account, in their browser
              alone. An account still in onboarding is a common thing to look at,
              so it belongs on this branch too. */}
          <AdminViewBar />
        </div>
      </ThemeProvider>
    );
  }

  return (
    <ThemeProvider>
    <script dangerouslySetInnerHTML={{ __html: themeScript }} />
    <SessionWatcher />
    <Suspense>
    <WorkspaceProvider>
      <CanvasProvider>
        <OnboardingGuard>
          <div className="bg-sand h-screen relative flex">
            <PaperTexture />
            {/* Col 1 — full-height left rail. Logo pinned at the top, then the
                nav groups stacked top-down (New/History/Alerts + panel nav +
                Settings/Docs). shrink-0 so it reserves horizontal space and the
                workspace columns render to its right, running clean to the top.
                No left padding: the cards are cut into the viewport's left edge
                (see railCard.js), so the column is the 60px rail plus the gutter
                that separates it from the workspace, and nothing else. */}
            {/* The bottom padding reserves exactly the fixed bottom-left dock
                (FeedbackWidget) so the expanded sidebar grows to the largest
                height that still clears it, then scrolls internally. Measured
                bottom-up: bottom-6 (24) + the dock card's border-y (2) + its
                py-1.5 (12) + three 36px rows (108) + two gap-0.5 (4) = 150, plus
                the same gap-2 (8) the rail cards use between themselves = 158.
                Update this if a button is added to the dock or a row's height
                changes. */}
            <div className="flex flex-col items-stretch justify-start gap-2 pr-3 pt-3 pb-[158px] shrink-0 min-h-0 w-[calc(60px+0.75rem)]">
              <div className="shrink-0 flex flex-col items-stretch gap-1">
                <SidebarLogo />
                <BetaBadge />
              </div>
              <ChatRailPanel />
              <AppSidebar />
            </div>
            {/* Cols 2 + 3 — panel + chat, filling the full viewport height. */}
            <div className="flex flex-1 min-h-0 relative z-10 overflow-hidden">
              <WorkspaceShell />
            </div>
            {/* Onboarding checklist floats over the top-right corner. */}
            <GettingStartedFloat />
            {isDesignPreview && (
              <div className="absolute inset-0 bg-paper overflow-y-auto z-10">
                {children}
              </div>
            )}
          </div>
          <CanvasModal />
          <FeedbackWidget />
          {/* Bottom right. FeedbackWidget docks bottom LEFT, so they don't meet. */}
          <ChallengeDock />
          {/* Bottom right too. Dev + preview only, so it never shares the
              corner with the dock on a real account. */}
          <ResetWelcomeButton />
          {/* Top centre, clear of the logo and the checklist that floats top
              right. Renders only for an admin viewing this account. */}
          <AdminViewBar />
        </OnboardingGuard>
      </CanvasProvider>
    </WorkspaceProvider>
    </Suspense>
    </ThemeProvider>
  );
}
