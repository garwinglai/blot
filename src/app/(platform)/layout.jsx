"use client";

import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useRef } from "react";
import { FeedbackWidget } from "@/components/features/feedback";
import { WorkspaceProvider } from "@/contexts/WorkspaceContext";
import { CanvasProvider } from "@/contexts/CanvasContext";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { useOnboarding } from "@/hooks";
import AppSidebar from "@/components/features/platform/AppSidebar";
import ChatRailPanel from "@/components/features/platform/ChatRailPanel";
import WorkspaceShell from "@/components/features/platform/WorkspaceShell";
import CanvasModal from "@/components/features/platform/CanvasModal";
import TopBar from "./TopBar";
import TopBarLogo from "./TopBarLogo";

// Runs from the SSR'd HTML before the platform paints, so dark mode never
// flashes light first. Only platform routes render this layout, so the public
// marketing pages stay light regardless of the saved preference.
const themeScript = `(function(){try{var t=localStorage.getItem('blot-theme');var d=t?t==='dark':window.matchMedia('(prefers-color-scheme: dark)').matches;if(d)document.documentElement.classList.add('dark');}catch(e){}})();`;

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
  const isDocumentation = pathname.startsWith("/documentation");

  useEffect(() => {
    if (loading) return;
    if (!completed && !isOnboarding && !isSettings && !isDocumentation) {
      router.replace("/onboarding");
    }
    // Silently refresh Shopify data if stale (>24h) — once per session
    if (completed && !syncedRef.current) {
      syncedRef.current = true;
      fetch("/api/shopify/sync", { method: "POST" }).catch(() => {});
    }
  }, [completed, loading, isOnboarding, isSettings, isDocumentation, router]);

  if (loading) return null;
  if (!completed && !isOnboarding && !isSettings && !isDocumentation) return null;

  return children;
}

export default function PlatformLayout({ children }) {
  const pathname = usePathname();
  const isSettings = pathname.startsWith("/settings");
  const isDocumentation = pathname.startsWith("/documentation");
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
        <div className="bg-paper h-screen overflow-y-auto relative flex flex-col">
          <PaperTexture />
          <div className="relative z-10 flex-1 flex items-center justify-center">
            {children}
          </div>
        </div>
      </ThemeProvider>
    );
  }

  return (
    <ThemeProvider>
    <script dangerouslySetInnerHTML={{ __html: themeScript }} />
    <Suspense>
    <WorkspaceProvider>
      <CanvasProvider>
        <OnboardingGuard>
          <div className="bg-paper h-screen relative flex">
            <PaperTexture />
            {/* Pinned to the screen's top-left, outside the rail/workspace
                columns, so the logo aligns flush to the device's left edge. */}
            <TopBarLogo />
            {/* Full-height left rail — history button + sidebar centered as one
                unit against the full viewport height. In-flow + shrink-0 so it
                reserves horizontal space and any opened panel renders to its
                right, never beneath it. TopBar sits above the workspace only. */}
            <div className="flex flex-col items-stretch justify-center gap-3 pl-5 pr-2.5 shrink-0 w-[calc(68px+1.875rem)]">
              <ChatRailPanel />
              <AppSidebar />
            </div>
            <div className="flex flex-col flex-1 min-w-0">
              <TopBar />
              <div className="flex flex-1 min-h-0 relative z-10 overflow-hidden">
                <WorkspaceShell />
              </div>
            </div>
            {(isSettings || isDocumentation || isDesignPreview) && (
              <div className="absolute inset-0 bg-paper overflow-y-auto z-10">
                {children}
              </div>
            )}
          </div>
          <CanvasModal />
          <FeedbackWidget />
          {process.env.NODE_ENV === "development" && (
            <button
              type="button"
              onClick={async () => {
                try {
                  await fetch("/api/getting-started/reset", { method: "POST" });
                } catch {}
                sessionStorage.setItem("blot:welcomeFlow", "true");
                window.location.href = "/home";
              }}
              className="fixed bottom-3 right-3 z-50 px-2 py-1 text-[10px] font-mono text-slate/50 hover:text-slate bg-paper/80 border border-slate/20 rounded-md transition-colors"
            >
              Reset Welcome
            </button>
          )}
        </OnboardingGuard>
      </CanvasProvider>
    </WorkspaceProvider>
    </Suspense>
    </ThemeProvider>
  );
}
