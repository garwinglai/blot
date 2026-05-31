"use client";

import { HERO_V2 } from "@/content/landing-v2";
import WaitlistForm from "./WaitlistForm";
import Countdown from "./Countdown";

export default function HeroV2() {
  return (
    <section className="pb-12 md:pb-14 px-6">
      <div className="max-w-4xl mx-auto flex flex-col items-center">
        <div className="mb-8 md:mb-12 flex flex-col items-center gap-2">
          <div className="px-4 py-2 rounded-full border border-silver/30 bg-silver/5 flex items-center gap-2.5">
            <span className="px-2 py-0.5 rounded-md bg-grape text-cream text-xs font-semibold tracking-wide">
              {HERO_V2.banner.badge}
            </span>
            <span className="text-sm text-slate font-medium">
              {HERO_V2.banner.label} <Countdown deadline={HERO_V2.banner.deadline} />
            </span>
          </div>
          <span className="text-xs text-slate/80 font-medium">
            {HERO_V2.banner.socialProof}
          </span>
        </div>

        <h1 className="text-5xl lg:text-6xl font-bold text-ink leading-[1.05] tracking-tight mb-4 text-center">
          {HERO_V2.headline}
        </h1>

        <p className="text-2xl lg:text-3xl text-slate font-medium mb-10 md:mb-12">
          {HERO_V2.headlineFoil}
        </p>

        <WaitlistForm />
      </div>
    </section>
  );
}
