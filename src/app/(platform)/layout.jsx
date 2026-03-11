"use client";

import { PlatformNav } from "@/components/features/platform";
import { FeedbackWidget } from "@/components/features/feedback";
import { HomeNavProvider } from "@/contexts/HomeNavContext";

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
  return (
    <HomeNavProvider>
      <PlatformNav />
      <div className="bg-paper min-h-screen relative">
        <PaperTexture />
        <div className="pt-12 relative z-10">{children}</div>
      </div>
      <FeedbackWidget />
    </HomeNavProvider>
  );
}
