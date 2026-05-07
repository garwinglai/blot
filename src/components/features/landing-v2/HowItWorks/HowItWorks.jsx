"use client";

import Image from "next/image";
import { HOW_IT_WORKS } from "@/content/landing-v2";

export default function HowItWorksV2() {
  return (
    <section className="pt-16 pb-24 px-6">
      <div className="max-w-4xl mx-auto">
        <h2 className="text-xs text-slate text-center mb-6 uppercase tracking-[0.2em]">
          How it works
        </h2>

        <div className="relative">
          <div className="hidden md:flex absolute top-[72px] left-[22%] w-[14%] justify-between items-center">
            {[...Array(5)].map((_, i) => (
              <div
                key={i}
                className="w-2 h-2 rounded-full animate-dot-pulse"
                style={{ animationDelay: `${i * 0.15}s` }}
              />
            ))}
          </div>
          <div className="hidden md:flex absolute top-[72px] right-[22%] w-[14%] justify-between items-center">
            {[...Array(5)].map((_, i) => (
              <div
                key={i}
                className="w-2 h-2 rounded-full animate-dot-pulse"
                style={{ animationDelay: `${(i + 6) * 0.15}s` }}
              />
            ))}
          </div>

          <div className="flex flex-col md:flex-row items-center md:items-start justify-between gap-12 md:gap-8">
            {HOW_IT_WORKS.map((step, index) => (
              <div key={index} className="flex flex-col items-center max-w-[220px]">
                <div className="w-40 h-40 -mb-2 relative z-10">
                  <Image
                    src={step.image}
                    alt={step.alt}
                    width={160}
                    height={160}
                    className="object-contain"
                  />
                </div>

                <h3 className="text-lg font-semibold text-ink text-center">{step.title}</h3>

                <div className="w-8 h-px bg-grape/40 my-3" />

                <div className="text-sm text-slate space-y-1.5 text-center">
                  {step.bullets.map((text, i) => (
                    <p key={i}>{text}</p>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
