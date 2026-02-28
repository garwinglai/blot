"use client";

import Image from "next/image";

export default function Hero() {
  return (
    <section className="pb-8 px-6">
      <div className="max-w-4xl mx-auto flex flex-col items-center">
        {/* Announcement bubble */}
        <div className="mb-6 md:mb-20 px-4 py-2 rounded-xl border border-silver/30 bg-silver/5 flex items-center gap-3">
          <span className="px-2.5 py-0.5 rounded-md bg-grape text-paper text-xs font-medium">
            Early Access
          </span>
          <span className="text-sm text-slate font-medium">Coming soon</span>
        </div>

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
