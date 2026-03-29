"use client";

import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";

import { useWorkspace } from "@/contexts/WorkspaceContext";
import { NotificationBell } from "@/components/features/platform/NotificationBell";

export default function TopBar() {
  const { activePanel, closePanel, triggerNewChat } = useWorkspace();
  const router = useRouter();

  const handleLogoClick = (e) => {
    e.preventDefault();
    closePanel();
    triggerNewChat();
    router.push("/home");
  };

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
    <div className="relative z-20 flex items-center justify-between px-5 pt-4 pb-1">
      <Link href="/home" onClick={handleLogoClick} className="hover:opacity-80 transition-opacity">
        <Image
          src="/logo/wordmark-primary.png"
          alt="Blot"
          width={80}
          height={24}
          className="h-5 w-auto"
          unoptimized
          priority
        />
      </Link>
      <div className="flex items-center gap-2">
        <NotificationBell />
        <Link
          href="/settings"
          onClick={handleSettingsClick}
          className="p-1.5 rounded-lg text-ink/70 hover:text-ink/50 active:text-ink/40 transition-colors"
        >
          <span className="text-sm">Settings</span>
        </Link>
      </div>
    </div>
  );
}
