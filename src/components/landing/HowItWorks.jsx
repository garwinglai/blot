"use client";

import Image from "next/image";

/**
 * HowItWorks - Three-step horizontal process section
 * Minimal layout with Blottie illustrations and animated dot connector
 */

const STEPS = [
  {
    image: "/logo/Blottie_Coffee.png",
    alt: "Blottie with coffee",
    title: "Share your brand",
    line1: "Connect your accounts and tell us about your business.",
    line2: "Blot learns your style, voice, and goals.",
  },
  {
    image: "/logo/Blottie_Construction.png",
    alt: "Blottie working",
    title: "Blot gets to work",
    line1: "Ads, emails, leads — Blot handles it all.",
    line2: "Clear recommendations, no dashboards to learn.",
  },
  {
    image: "/logo/Blottie_Chart.png",
    alt: "Blottie with chart",
    title: "You grow",
    line1: "Focus on your business, Blot handles the growth.",
    line2: "And we keep shipping new tools to help you scale.",
  },
];

export default function HowItWorks() {
  return (
    <section className="pt-16 pb-24 px-6">
      <div className="max-w-5xl mx-auto">
        {/* Section title */}
        <h2 className="text-3xl font-semibold text-ink text-center mb-16">
          How Blot works
        </h2>

        {/* Steps container */}
        <div className="relative">
          {/* Dot connectors between steps - hidden on mobile */}
          {/* First segment: between step 1 and step 2 */}
          <div className="hidden md:flex absolute top-[72px] left-[13%] w-[28%] justify-between items-center">
            {[...Array(7)].map((_, i) => (
              <div
                key={i}
                className={`w-2 h-2 rounded-full ${i === 0 ? 'invisible' : 'animate-dot-pulse'}`}
                style={{
                  animationDelay: `${i * 0.15}s`,
                }}
              />
            ))}
          </div>
          {/* Second segment: between step 2 and step 3 */}
          <div className="hidden md:flex absolute top-[72px] right-[13%] w-[28%] justify-between items-center">
            {[...Array(7)].map((_, i) => (
              <div
                key={i}
                className={`w-2 h-2 rounded-full ${i === 6 ? 'invisible' : 'animate-dot-pulse'}`}
                style={{
                  animationDelay: `${(i + 8) * 0.15}s`,
                }}
              />
            ))}
          </div>

          {/* Steps */}
          <div className="flex flex-col md:flex-row items-center md:items-start justify-between gap-12 md:gap-8">
            {STEPS.map((step, index) => (
              <div
                key={index}
                className="flex flex-col items-center text-center max-w-[200px]"
              >
                {/* Blottie illustration */}
                <div className="w-40 h-40 mb-2 relative z-10">
                  <Image
                    src={step.image}
                    alt={step.alt}
                    width={160}
                    height={160}
                    className="object-contain"
                  />
                </div>

                {/* Title */}
                <h3 className="font-semibold text-ink mb-2">{step.title}</h3>

                {/* Description */}
                <p className="text-sm text-slate">{step.line1}</p>
                <p className="text-sm text-slate mt-2">{step.line2}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
