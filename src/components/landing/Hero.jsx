"use client";

import Image from "next/image";
import { ChevronRightIcon } from "@heroicons/react/24/outline";

export default function Hero({ onOpenWaitlist }) {
  return (
    <section className="pt-32 pb-8 px-6">
      <div className="max-w-4xl mx-auto flex flex-col items-center">
        {/* Announcement bubble */}
        <button
          onClick={onOpenWaitlist}
          className="mb-12 px-4 py-2 rounded-xl border border-sketch/30 bg-sketch/5 hover:bg-sketch/15 hover:border-sketch/50 transition-all duration-200 flex items-center gap-3 group"
        >
          <span className="px-2.5 py-0.5 rounded-md bg-plum text-paper text-xs font-medium">
            Early Access
          </span>
          <span className="text-sm text-graphite font-medium">
            Launching January 2026
          </span>
          <ChevronRightIcon className="w-4 h-4 text-graphite group-hover:translate-x-0.5 transition-transform" />
        </button>

        <h1 className="text-4xl lg:text-5xl font-bold text-ink leading-tight mb-2 text-center">
          <span className="inline-flex items-baseline gap-2">
            Your companion
            <Image
              src="/logo/Blottie_Tilting_Solo.png"
              alt="Blot"
              width={56}
              height={56}
              quality={100}
              priority
              unoptimized
              className="inline-block align-baseline"
            />
            <span className="-ml-2">,</span>
          </span>
          <br />
          for serious growth.
        </h1>

        <p className="text-lg text-graphite leading-relaxed max-w-3xl text-center">
          The AI platform for ads, leads, emails, and more.
        </p>
      </div>
    </section>
  );
}
