"use client";

import Link from "next/link";
import Image from "next/image";
import PushToggle from "@/components/features/admin/PushToggle";

export default function AdminTopBar({ email }) {
  return (
    <div className="relative z-20 flex items-center justify-between px-5 pt-4 pb-1">
      <Link href="/admin" className="hover:opacity-80 transition-opacity">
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
      <div className="flex items-center gap-3">
        <PushToggle />
        {/* Hidden on phones. In the installed home-screen app this bar is only
            as wide as a handset, and knowing which account you are is worth
            less there than the notification controls next to it. */}
        <span className="hidden sm:inline text-xs text-slate">{email}</span>
        <Link
          href="/admin"
          className="p-1.5 rounded-lg text-ink/70 hover:text-ink/50 active:text-ink/40 transition-colors"
        >
          <span className="text-sm">Settings</span>
        </Link>
      </div>
    </div>
  );
}
