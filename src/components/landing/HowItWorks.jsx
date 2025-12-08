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
    bullets: [
      "Connect your accounts and tell us about your business",
      "Blot learns your style, voice, and goals",
    ],
  },
  {
    image: "/logo/Blottie_Construction.png",
    alt: "Blottie working",
    title: "Blot gets to work",
    bullets: [
      "Ads, emails, leads — Blot handles it all",
      "Clear recommendations, no dashboards to learn",
    ],
  },
  {
    image: "/logo/Blottie_Chart.png",
    alt: "Blottie with chart",
    title: "You grow",
    bullets: [
      "Focus on your business, Blot handles the growth",
      "We keep shipping new tools to help you scale",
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
              <div
                key={index}
                className="flex flex-col items-center max-w-[200px]"
              >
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

                {/* Bullet points */}
                <ul className="text-sm text-slate space-y-1.5 text-left">
                  {step.bullets.map((bullet, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="text-grape mt-0.5">•</span>
                      <span>{bullet}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
