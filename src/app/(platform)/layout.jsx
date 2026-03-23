"use client";

import { usePathname } from "next/navigation";
import { FeedbackWidget } from "@/components/features/feedback";
import { WorkspaceProvider } from "@/contexts/WorkspaceContext";
import { CanvasProvider } from "@/contexts/CanvasContext";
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

export default function PlatformLayout({ children }) {
  const pathname = usePathname();
  const isSettings = pathname.startsWith("/settings");

  return (
    <WorkspaceProvider>
      <CanvasProvider>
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
      </CanvasProvider>
    </WorkspaceProvider>
  );
}
