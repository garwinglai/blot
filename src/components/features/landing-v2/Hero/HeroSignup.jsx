"use client";

import { ArrowRightIcon } from "@heroicons/react/24/outline";
import { HERO_V2 } from "@/content/landing-v2";

// Hero CTA: credits assurance over a single ink button that opens the signup
// modal. The only call to action above the fold.
export default function HeroSignup({ onOpenSignup }) {
  return (
    <div className="flex flex-col items-center">
      <button
        onClick={onOpenSignup}
        className="group inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-full bg-ink text-cream text-sm font-semibold shadow-lg shadow-ink/10 transition-all hover:opacity-90 hover:shadow-ink/15"
      >
        {HERO_V2.ctaPrimary}
        <ArrowRightIcon className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
      </button>
      <p className="text-center text-[13px] text-slate/90 mt-4">
        {HERO_V2.creditsNote}
      </p>
    </div>
  );
}
