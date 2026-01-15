"use client";

import Image from "next/image";

/**
 * HowItWorks - Three-step horizontal process section
 * Minimal layout with Blottie illustrations and animated dot connector
 */

const STEPS = [
  {
    image: "/blottie/coffee.png",
    alt: "Blottie learning your brand",
    title: "We learn your brand",
    bullets: [
      "Drop your URL, we handle the rest",
      "Colors, fonts, logos, voice — captured instantly",
    ],
  },
  {
    image: "/blottie/chart.png",
    alt: "Blottie finding leads",
    title: "We find your leads",
    bullets: [
      "Search by role, industry, company size",
      "Enriched profiles ready for outreach",
    ],
  },
  {
    image: "/blottie/construction.png",
    alt: "Blottie creating ads",
    title: "We create your ads",
    bullets: [
      "On-brand visuals from a single prompt",
      "Edit, refine, and launch in minutes",
    ],
  },
];

export default function HowItWorks() {
  return (
    <section className="pt-16 pb-24 px-6">
      <div className="max-w-4xl mx-auto">
        {/* Section title */}
        <h2 className="text-xs text-slate text-center mb-6 uppercase tracking-[0.2em]">
          How it works
        </h2>

        {/* Steps container */}
        <div className="relative">
          {/* Dot connectors between steps - hidden on mobile */}
          {/* First segment: between step 1 and step 2 */}
          <div className="hidden md:flex absolute top-[72px] left-[22%] w-[14%] justify-between items-center">
            {[...Array(5)].map((_, i) => (
              <div
                key={i}
                className="w-2 h-2 rounded-full animate-dot-pulse"
                style={{
                  animationDelay: `${i * 0.15}s`,
                }}
              />
            ))}
          </div>
          {/* Second segment: between step 2 and step 3 */}
          <div className="hidden md:flex absolute top-[72px] right-[22%] w-[14%] justify-between items-center">
            {[...Array(5)].map((_, i) => (
              <div
                key={i}
                className="w-2 h-2 rounded-full animate-dot-pulse"
                style={{
                  animationDelay: `${(i + 6) * 0.15}s`,
                }}
              />
            ))}
          </div>

          {/* Steps */}
          <div className="flex flex-col md:flex-row items-center md:items-start justify-between gap-12 md:gap-8">
            {STEPS.map((step, index) => (
              <div key={index} className="flex flex-col items-center max-w-[200px]">
                {/* Blottie illustration */}
                <div className="w-40 h-40 -mb-2 relative z-10">
                  <Image
                    src={step.image}
                    alt={step.alt}
                    width={160}
                    height={160}
                    className="object-contain"
                  />
                </div>

                {/* Title */}
                <h3 className="text-lg font-semibold text-ink">{step.title}</h3>

                {/* Divider */}
                <div className="w-8 h-px bg-grape/40 my-3" />

                {/* Description text */}
                <div className="text-sm text-slate space-y-1.5 text-left">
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
