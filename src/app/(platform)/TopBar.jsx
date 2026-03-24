"use client";

import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";

import { useWorkspace } from "@/contexts/WorkspaceContext";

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
    <div className="relative z-10 flex items-center justify-between px-5 pt-4 pb-1">
      <Link href="/home" onClick={handleLogoClick} className="hover:opacity-80 transition-opacity">
        <Image
          src="/logo/wordmark-primary.png"
          alt="Blot"
          width={80}
          height={24}
          className="h-5 w-auto"
          priority
        />
      </Link>
      <Link
        href="/settings"
        onClick={handleSettingsClick}
        className="p-1.5 rounded-lg text-ink/100 hover:text-ink hover:bg-ink/10 transition-colors"
      >
        <span className="text-sm">Settings</span>
      </Link>
    </div>
  );
}
