"use client";

import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useTransition } from "react";

import { useWorkspace } from "@/contexts/WorkspaceContext";

// Pinned to the top-left of the platform screen, independent of the left rail.
// Living outside TopBar (which sits in the workspace column, offset by the
// rail's width) is what lets the logo align flush to the device's left edge.
export default function TopBarLogo() {
  const { closePanel, triggerNewChat } = useWorkspace();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const handleLogoClick = (e) => {
    e.preventDefault();
    closePanel();
    triggerNewChat();
    startTransition(() => router.push("/home"));
  };

  return (
    <Link
      href="/home"
      onClick={handleLogoClick}
      className={`absolute top-2 left-5 z-[31] flex items-center gap-2 p-1.5 hover:opacity-80 transition-opacity ${
        isPending ? "opacity-60" : ""
      }`}
    >
      {/* Both marks render; the `.dark` class (set pre-paint in the layout's
          theme script) shows the right one via CSS — same mechanism that themes
          the rest of the app, so no flash and no dependency on React hydration.
          See `.logo-light`/`.logo-dark` in globals.css. */}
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
  );
}
