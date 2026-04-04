"use client";

import { usePathname, useRouter } from "next/navigation";
import { useState, useEffect, useRef } from "react";
import { FeedbackWidget } from "@/components/features/feedback";
import { WorkspaceProvider, useWorkspace } from "@/contexts/WorkspaceContext";
import { CanvasProvider } from "@/contexts/CanvasContext";
import { useOnboarding } from "@/hooks";
import { useGettingStarted } from "@/hooks/getting-started";
import { GettingStartedChecklist } from "@/components/features/home/GettingStartedChecklist";
import AppSidebar from "@/components/features/platform/AppSidebar";
import WorkspaceShell from "@/components/features/platform/WorkspaceShell";
import TopBar from "./TopBar";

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

function FloatingChecklist() {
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

function DevPanelButtons() {
  const { openPanel } = useWorkspace();
  const panels = [
    { key: "brandkit", label: "Brand Kit" },
    { key: "assets", label: "Assets" },
    { key: "products", label: "Products" },
    { key: "settings", label: "Settings" },
    { key: "campaigns", label: "Campaigns" },
  ];
  return (
    <div className="fixed bottom-3 left-3 z-50 flex gap-1.5">
      {panels.map(({ key, label }) => (
        <button
          key={key}
          type="button"
          onClick={() => {
            if (key === "products") openPanel("assets", { tab: "products" });
            else openPanel(key);
          }}
          className="px-2 py-1 text-[10px] font-mono text-slate/50 hover:text-slate bg-paper/80 border border-slate/20 rounded-md transition-colors"
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export default function PlatformLayout({ children }) {
  const pathname = usePathname();
  const isSettings = pathname.startsWith("/settings");
  const isOnboarding = pathname.startsWith("/onboarding");

  // Onboarding: minimal layout — no sidebar, no TopBar, no providers
  if (isOnboarding) {
    return (
      <div className="bg-paper h-screen overflow-y-auto relative flex flex-col">
        <PaperTexture />
        <div className="relative z-10 flex-1 flex items-center justify-center">
          {children}
        </div>
      </div>
    );
  }

  return (
    <WorkspaceProvider>
      <CanvasProvider>
        <OnboardingGuard>
          <div className="bg-paper h-screen relative flex flex-col">
            <PaperTexture />
            <TopBar />
            {isSettings ? (
              <div className="relative z-10 flex-1">{children}</div>
            ) : (
              <div className="flex flex-1 min-h-0 relative z-10 overflow-hidden">
                <div className="flex items-center pl-4 py-4 shrink-0">
                  <AppSidebar />
                </div>
                <WorkspaceShell />
              </div>
            )}
            <FloatingChecklist />
          </div>
          <FeedbackWidget />
          {process.env.NODE_ENV === "development" && (
            <>
              <DevPanelButtons />
              <button
                type="button"
                onClick={() => {
                  sessionStorage.setItem("blot:welcomeFlow", "true");
                  window.location.href = "/home";
                }}
                className="fixed bottom-3 right-3 z-50 px-2 py-1 text-[10px] font-mono text-slate/50 hover:text-slate bg-paper/80 border border-slate/20 rounded-md transition-colors"
              >
                Reset Welcome
              </button>
            </>
          )}
        </OnboardingGuard>
      </CanvasProvider>
    </WorkspaceProvider>
  );
}
