"use client";

import Image from "next/image";

/**
 * What fills the chat column while the walkthrough is being got ready.
 *
 * One card covers the whole wait, so a new owner arriving from /start does not
 * see the idle composer and an empty thread flash by before the walkthrough.
 *
 * ⚠️ Both logos render and CSS picks one, same as RailLogo and BlotLockMark. The
 * `.dark` class is set pre-paint by the layout's theme script, so branching in JS
 * would flash the wrong mark on first load.
 */
export default function TutorialLoading() {
  const imgProps = {
    width: 34,
    height: 34,
    style: { height: 34, width: 34 },
    unoptimized: true,
  };

  return (
    <div
      className="flex h-full flex-col items-center justify-center gap-4 px-6"
      role="status"
      aria-live="polite"
    >
      {/* The pulse is on the mark rather than a spinner, so this reads as Blot
          arriving, not as a request in flight. */}
      <span className="relative grid h-[34px] w-[34px] place-items-center motion-safe:animate-pulse">
        <Image
          {...imgProps}
          alt=""
          src="/logo/primary.svg"
          className="logo-light col-start-1 row-start-1 object-contain"
        />
        <Image
          {...imgProps}
          alt=""
          src="/logo/primary_white.svg"
          className="logo-dark col-start-1 row-start-1 object-contain"
        />
      </span>
      <div className="space-y-1 text-center">
        <p className="text-[14px] font-medium text-ink">Setting up your walkthrough</p>
        <p className="text-[13px] leading-snug text-slate">
          One minute with me and you will know where everything is.
        </p>
      </div>
    </div>
  );
}
