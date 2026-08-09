"use client";

import Image from "next/image";

/**
 * The wait while Blot opens the owner's page.
 *
 * It is a LONG wait — the page is fetched and rendered live on two devices, which takes seconds,
 * not milliseconds. Two grey rectangles for that long read as a broken modal: nothing says work is
 * happening, nothing says what is being waited for, and the shapes don't match what arrives.
 *
 * So: say what Blot is doing, in the shape it will arrive in. The left block is page-shaped and
 * the right is list-shaped, so when the real thing lands nothing jumps.
 */
export default function PreviewLoading() {
  return (
    <div className="flex h-full gap-4" aria-busy="true" aria-label="Loading your page preview">
      <div className="relative min-h-0 flex-1 overflow-hidden rounded-lg border border-slate/10 bg-slate/[0.04]">
        {/* The house skeleton sweep, not a bespoke one. Same motion as every other loading
            surface, which is the point: one vocabulary, no new glimmer effect. */}
        <div className="absolute inset-0 animate-skeleton-shimmer opacity-60" />
        <div className="relative flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
          <Image src="/logo/primary.svg" alt="" width={28} height={28} unoptimized className="h-7 w-7 animate-pulse dark:hidden" />
          <Image src="/logo/primary_white.svg" alt="" width={28} height={28} unoptimized className="hidden h-7 w-7 animate-pulse dark:block" />
          <p className="text-[13px] font-medium text-ink">Loading your web preview</p>
          <p className="max-w-[260px] text-[12px] leading-relaxed text-ink/50">
            Blot is opening your page on a phone and a desktop. This takes a few seconds.
          </p>
        </div>
      </div>

      {/* The recommendation rows, in their real shape and count. */}
      <div className="hidden w-[280px] shrink-0 flex-col gap-1.5 md:flex">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="h-16 shrink-0 animate-pulse rounded-lg border border-slate/10 bg-slate/[0.05]"
            style={{ animationDelay: `${i * 160}ms` }}
          />
        ))}
      </div>
    </div>
  );
}
