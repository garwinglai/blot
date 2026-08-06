"use client";

import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useTransition } from "react";

import { useWorkspace } from "@/contexts/WorkspaceContext";

// Blot mark at the top of the left rail (col 1). Compact + centered so it fits
// the narrow rail; clicking it closes any open panel and starts a fresh chat,
// same as the old top-bar logo did.
export default function SidebarLogo() {
  const { closePanel, triggerNewChat } = useWorkspace();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const handleLogoClick = (e) => {
    e.preventDefault();
    closePanel();
    triggerNewChat();
    startTransition(() => router.push("/home"));
  };

  // shrink-0 so a tall expanded sidebar below absorbs all the squeeze itself
  // instead of stealing a few pixels off the mark.
  return (
    <Link
      href="/home"
      onClick={handleLogoClick}
      aria-label="Blot home"
      className={`shrink-0 flex items-center justify-center py-1.5 hover:opacity-80 transition-opacity ${
        isPending ? "opacity-60" : ""
      }`}
    >
      {/* Both marks render; the `.dark` class (set pre-paint in the layout's
          theme script) shows the right one via CSS. See `.logo-light` /
          `.logo-dark` in globals.css. */}
      <Image
        src="/logo/primary.svg"
        alt="Blot"
        width={28}
        height={28}
        className="logo-light h-6 w-auto"
        unoptimized
        priority
      />
      <Image
        src="/logo/primary_white.svg"
        alt="Blot"
        width={28}
        height={28}
        className="logo-dark h-6 w-auto"
        unoptimized
        priority
      />
    </Link>
  );
}
