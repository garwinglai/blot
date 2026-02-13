"use client";

import Image from "next/image";
import { ChevronRightIcon } from "@heroicons/react/24/outline";
import { CONFIG } from "@/content";
import { CountdownTimer } from "@/components/ui";

export default function Hero({ onOpenWaitlist }) {
  return (
    <section className="pb-8 px-6">
      <div className="max-w-4xl mx-auto flex flex-col items-center">
        {/* Announcement bubble */}
        <button
          onClick={onOpenWaitlist}
          className="mb-6 md:mb-20 px-4 py-2 rounded-xl border border-silver/30 bg-silver/5 hover:bg-silver/15 hover:border-silver/50 transition-all duration-200 flex items-center gap-3 group"
        >
          <span className="px-2.5 py-0.5 rounded-md bg-grape text-paper text-xs font-medium">
            {CONFIG.phase}
          </span>
          <div className="flex flex-col items-start">
            <span className="text-sm text-slate font-medium">
              Launching in <CountdownTimer targetDate={CONFIG.launchDate} variant="compact" />

            </span>
            <span className="text-xs text-slate font-medium">
              February 24th
            </span>
          </div>
          <ChevronRightIcon className="w-4 h-4 text-slate group-hover:translate-x-0.5 transition-transform" />
        </button>

        <h1 className="text-4xl lg:text-5xl font-bold text-ink leading-tight mb-2 text-center">
          <span className="inline-flex items-baseline gap-2">
            Your companion
            <Image
              src="/blottie/tilting.png"
              alt="Blot"
              width={56}
              height={56}
              priority
              unoptimized
              className="inline-block align-baseline"
            />
            <span className="-ml-2">,</span>
          </span>
          <br />
          for serious growth.
        </h1>

        <p className="text-lg text-slate leading-relaxed max-w-3xl text-center">
          The AI platform for ads, leads, emails, and more.
        </p>
      </div>
    </section>
  );
}
