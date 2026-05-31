"use client";

import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useTransition } from "react";

import { useWorkspace } from "@/contexts/WorkspaceContext";
import { NotificationBell } from "@/components/features/platform/NotificationBell";
import ChatContextChip from "./ChatContextChip";

export default function TopBar() {
  const { activePanel, closePanel, triggerNewChat } = useWorkspace();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const handleLogoClick = (e) => {
    e.preventDefault();
    closePanel();
    triggerNewChat();
    startTransition(() => router.push("/home"));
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
    <div className={`relative z-30 flex items-center px-5 pt-2 pb-0.5 transition-opacity ${isPending ? "opacity-60" : ""}`}>
      <div className="flex-1 flex items-center">
        <Link href="/home" onClick={handleLogoClick} className="flex items-center gap-2 hover:opacity-80 transition-opacity">
          {/* Both marks render; the `.dark` class (set pre-paint in the
              layout's theme script) shows the right one via CSS — same
              mechanism that themes the rest of the app, so no flash and no
              dependency on React hydration. See `.logo-light`/`.logo-dark`
              in globals.css. */}
          <Image
            src="/logo/primary.svg"
            alt="Blot"
            width={24}
            height={24}
            className="logo-light h-5 w-auto"
            unoptimized
            priority
          />
          <Image
            src="/logo/primary_white.svg"
            alt="Blot"
            width={24}
            height={24}
            className="logo-dark h-5 w-auto"
            unoptimized
            priority
          />
          <span className="text-sm text-ink/70">Ready to work</span>
        </Link>
      </div>
      <div className="flex-1 flex justify-center">
        <ChatContextChip />
      </div>
      <div className="flex-1 flex items-center justify-end gap-2">
        <NotificationBell />
        <Link
          href="/settings"
          onClick={handleSettingsClick}
          prefetch
          className="p-1.5 rounded-lg text-ink/70 hover:text-ink/50 active:text-ink/40 transition-colors"
        >
          <span className="text-sm">Settings</span>
        </Link>
      </div>
    </div>
  );
}
