"use client";

import Image from "next/image";
import { HERO_V2 } from "@/content/landing-v2";
import WaitlistForm from "./WaitlistForm";

export default function HeroV2() {
  return (
    <section className="pb-12 md:pb-14 px-6">
      <div className="max-w-4xl mx-auto flex flex-col items-center">
        <div className="mb-8 md:mb-14 px-4 py-2 rounded-xl border border-silver/30 bg-silver/5 flex items-center gap-3">
          <span className="px-2.5 py-0.5 rounded-md bg-grape text-paper text-xs font-medium">
            {HERO_V2.eyebrow}
          </span>
          <span className="text-sm text-slate font-medium">
            {HERO_V2.eyebrowDetail}
          </span>
        </div>

        <h1 className="text-4xl lg:text-5xl font-bold text-ink leading-tight mb-12 md:mb-14 text-center">
          <span className="inline-flex items-baseline gap-2">
            {HERO_V2.headline}
            <Image
              src="/blottie/tilting.png"
              alt="Blot"
              width={56}
              height={56}
              priority
              unoptimized
              className="inline-block align-baseline"
            />
          </span>
          <br />
          <span className="text-slate font-semibold">{HERO_V2.headlineFoil}</span>
        </h1>

        <p className="text-base md:text-lg text-slate leading-relaxed max-w-2xl text-center mb-3">
          {HERO_V2.subhead}
        </p>

        <WaitlistForm />
      </div>
    </section>
  );
}
