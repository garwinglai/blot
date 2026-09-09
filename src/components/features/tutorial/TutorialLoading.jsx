"use client";

import Image from "next/image";

/**
 * What fills the chat column while the walkthrough is being got ready.
 *
 * ⚠️ IT EXISTS TO REPLACE THREE SCREENS WITH ONE. Landing on /home out of /start
 * used to show the ordinary composer and its suggested prompts (nothing had
 * answered yet), then an empty thread (the tutorial conversation was being
 * created and navigated to), then the walkthrough — so the first thing a new
 * owner saw was the product flickering between two states it was never supposed
 * to be in. One honest card for the whole wait is both calmer and more truthful.
 *
 * ⚠️ IT NAMES WHAT IS COMING, NOT WHAT IS HAPPENING. "Loading" over a blank chat
 * says nothing about why the screen they were promised is not here; "Setting up
 * your walkthrough" is the same wait with the answer attached. The line under it
 * is what makes the wait feel bought rather than spent.
 *
 * ⚠️ BOTH LOGOS RENDER AND CSS PICKS ONE — the same trick as RailLogo and
 * BlotLockMark. The `.dark` class is set pre-paint by the layout's theme script,
 * so branching in JS here would flash the wrong mark on exactly the load this
 * component exists to keep calm.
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
      {/* ⚠️ THE PULSE IS ON THE MARK, NOT A SPINNER BESIDE IT. A spinner is the
          house style for "a request is in flight"; this is the product opening,
          which wants to read as Blot arriving rather than as a job running. */}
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
