"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { FeedbackWidget } from "@/components/features/feedback";
import { WorkspaceProvider } from "@/contexts/WorkspaceContext";
import { CanvasProvider } from "@/contexts/CanvasContext";
import { useOnboarding } from "@/hooks";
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

  const isOnboarding = pathname.startsWith("/onboarding");
  const isSettings = pathname.startsWith("/settings");

  useEffect(() => {
    if (loading) return;
    if (!completed && !isOnboarding && !isSettings) {
      router.replace("/onboarding");
    }
  }, [completed, loading, isOnboarding, isSettings, router]);

  if (loading) return null;
  if (!completed && !isOnboarding && !isSettings) return null;

  return children;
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
          <div className="bg-paper h-screen overflow-hidden relative flex flex-col">
            <PaperTexture />
            <TopBar />
            {isSettings ? (
              <div className="relative z-10 flex-1">{children}</div>
            ) : (
              <div className="flex flex-1 min-h-0 relative z-10">
                <div className="flex items-center pl-4 py-4 shrink-0">
                  <AppSidebar />
                </div>
                <WorkspaceShell />
              </div>
            )}
          </div>
          <FeedbackWidget />
        </OnboardingGuard>
      </CanvasProvider>
    </WorkspaceProvider>
  );
}
