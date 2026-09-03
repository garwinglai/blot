"use client";

import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { FeedbackWidget } from "@/components/features/feedback";
import { SessionWatcher } from "@/components/features/auth";
// ⚠️ STILL HERE THOUGH /auth/callback ALSO CLAIMS. This covers the path the
// callback never sees: an email confirmation link opened in a different browser,
// where the cookie is on this request and not on the one that created the
// session. The claim is idempotent in Postgres, so both running is free.
import ClaimLead from "@/components/features/onboarding/ClaimLead";
// ⚠️ THE SAME GAP AS ClaimLead, FOR CREDITS. /auth/callback grants the signup
// credits and starts the trial clock, but only when the PKCE code exchange
// succeeds — and it fails whenever the confirmation link is opened in a
// different browser than the one that signed up. Supabase confirms the email
// regardless, so the person signs in with their password (which never reaches
// the callback) onto an account with no credits and a trial pill still reading
// seven days. This provisions them on the first page instead. Idempotent.
import EnsureProvisioned from "@/components/features/billing/EnsureProvisioned";
import { WorkspaceProvider, useWorkspace } from "@/contexts/WorkspaceContext";
import { CanvasProvider } from "@/contexts/CanvasContext";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { useGettingStarted } from "@/hooks/getting-started";
import { GettingStartedChecklist } from "@/components/features/home/GettingStartedChecklist";
import TrialCountdownPill from "@/components/features/billing/TrialCountdownPill";
import AppSidebar from "@/components/features/platform/AppSidebar";
import { RAIL_WIDTH_PX } from "@/components/features/platform/railCard";
import ChatRailPanel from "@/components/features/platform/ChatRailPanel";
import WorkspaceShell from "@/components/features/platform/WorkspaceShell";
import CanvasModal from "@/components/features/platform/CanvasModal";
import AdminViewBar from "@/components/features/platform/AdminViewBar";
import SidebarLogo from "./SidebarLogo";
import BetaBadge from "./BetaBadge";
import ResetWelcomeButton from "./ResetWelcomeButton";

// Runs from the SSR'd HTML before the platform paints, so the theme never
// flashes. Dark is the platform default: only an explicit stored "light" (the
// user toggled it) opts out. The OS preference is deliberately ignored — Blot
// is dark because that is the product's identity, not because the laptop is.
// Must stay in sync with readPreferredDark in ThemeContext.
const themeScript = `(function(){try{if(localStorage.getItem('blot-theme')!=='light')document.documentElement.classList.add('dark');}catch(e){document.documentElement.classList.add('dark');}})();`;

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

/**
 * ⚠️ THIS USED TO BE OnboardingGuard AND THE GUARDING HALF IS GONE. It bounced
 * anyone with `onboarding_completed` false to /onboarding, and that route no
 * longer exists — onboarding happens at /start, before the account does, so
 * every account arrives finished. A guard that can only ever redirect to a dead
 * route is not a safety net, it is a trapdoor.
 *
 * ⚠️ IT ALSO HELD BACK THE FIRST RENDER (`if (loading) return null`) WAITING ON
 * an SWR fetch, on every platform page load, for a question nobody asks any
 * more. Dropping that is why the platform now paints without waiting.
 *
 * The Shopify refresh is the only part worth keeping, so it kept its own
 * component rather than being folded into the tree it used to wrap.
 */
function ShopifySync() {
  const syncedRef = useRef(false);

  useEffect(() => {
    // Silently refresh Shopify data if stale (>24h) — once per session.
    if (syncedRef.current) return;
    syncedRef.current = true;
    fetch("/api/shopify/sync", { method: "POST" }).catch(() => {});
  }, []);

  return null;
}

export default function PlatformLayout({ children }) {
  const pathname = usePathname();
  // Temporary preview route for the Phase 5 plan-brief redesign. Renders
  // children directly, bypassing WorkspaceShell. Delete this branch (and the
  // /design-preview folder) once the redesign lands.
  const isDesignPreview = pathname.startsWith("/design-preview");

  return (
    <ThemeProvider>
    <script dangerouslySetInnerHTML={{ __html: themeScript }} />
    <SessionWatcher />
    <ClaimLead />
    <EnsureProvisioned />
    <Suspense>
    <WorkspaceProvider>
      <CanvasProvider>
        <ShopifySync />
        <div className="bg-sand h-screen relative flex">
            {/* Col 1 — full-height left rail. Logo pinned at the top, then the
                nav groups stacked top-down (New/History/Alerts + panel nav +
                Settings/Docs). shrink-0 so it reserves horizontal space and the
                workspace columns render to its right, running clean to the top.
                No left padding: the cards are cut into the viewport's left edge
                (see railCard.js), so the column is the rail plus the gutter
                that separates it from the workspace, and nothing else. The width
                comes from RAIL_WIDTH_PX rather than a literal so the nav card and
                this column can't drift apart. The dock below sets its own,
                narrower width — its rows carry no labels. */}
            {/* The bottom padding reserves exactly the fixed bottom-left dock
                (FeedbackWidget) so the expanded sidebar grows to the largest
                height that still clears it, then scrolls internally. Measured
                bottom-up: bottom-6 (24) + the dock card's border-y (2) + its
                py-1.5 (12) + three 36px rows (108) + two gap-0.5 (4) = 150, plus
                the same gap-2 (8) the rail cards use between themselves = 158.
                Update this if a button is added to the dock or a row's height
                changes. */}
            <div
              className="flex flex-col items-stretch justify-start gap-2 pr-3 pt-3 pb-[158px] shrink-0 min-h-0"
              style={{ width: `calc(${RAIL_WIDTH_PX}px + 0.75rem)` }}
            >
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
          {/* Bottom right. Dev + preview only, so it never shares the
              corner with the dock on a real account. */}
          <ResetWelcomeButton />
          {/* Top centre, clear of the logo and the checklist that floats top
              right. Renders only for an admin viewing this account. */}
          <AdminViewBar />
          {/* Top centre too, sitting BELOW AdminViewBar rather than under it —
              both are fixed to the same corner at z-50. Renders only while a
              trial is actually running: subscribers and expired trials get
              nothing, so it is never a countdown at someone who has paid or a
              second copy of the paywall's news. */}
          <TrialCountdownPill />
      </CanvasProvider>
    </WorkspaceProvider>
    </Suspense>
    </ThemeProvider>
  );
}
