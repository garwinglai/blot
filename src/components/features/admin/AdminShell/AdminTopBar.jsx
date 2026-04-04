"use client";

import Link from "next/link";
import Image from "next/image";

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
        <span className="text-xs text-slate">{email}</span>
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
