"use client";

import Image from "next/image";
import OrbitingItems3D from "./OrbitingItems3D";

// AI tools that power Blot
const POWERED_BY_ITEMS = [
  { name: "OpenAI", logo: "/integrations/poweredby/openai.png" },
  { name: "Claude", logo: "/integrations/poweredby/claude.png" },
  { name: "Gemini", logo: "/integrations/poweredby/gemini.png" },
  { name: "Exa", logo: "/integrations/poweredby/exa.png" },
  { name: "Firecrawl", logo: "/integrations/poweredby/firecrawl.png" },
  { name: "Fal", logo: "/integrations/poweredby/fal.png" },
];

/**
 * PoweredBy - Section showing AI tools that power Blot
 * Features Blottie in center with orbiting AI tool logos
 */
export default function PoweredBy() {
  // Create logo elements for orbiting
  const orbitingLogos = POWERED_BY_ITEMS.map((item) => (
    <Image
      key={item.name}
      src={item.logo}
      alt={item.name}
      width={32}
      height={32}
      className="object-contain rounded"
    />
  ));

  // Center element: floating Blottie (2x size)
  const centerElement = (
    <div className="animate-float z-10">
      <div className="relative">
        <Image
          src="/blottie/tilting.png"
          alt="Blottie"
          width={200}
          height={200}
          className="object-contain"
        />
        {/* Subtle glow behind Blottie */}
        <div
          className="absolute inset-0 -z-10 blur-xl opacity-30"
          style={{
            background: "radial-gradient(circle, var(--color-grape) 0%, transparent 70%)",
          }}
        />
      </div>
    </div>
  );

  return (
    <section className="py-8 px-6">
      <div className="max-w-4xl mx-auto text-center">
        {/* Section title */}
        <h2 className="text-xs text-slate uppercase tracking-[0.2em] mb-2">
          Powered by
        </h2>
        <p className="text-slate text-sm mb-8">
          The best AI tools working together for you
        </p>

        {/* Orbiting animation */}
        <OrbitingItems3D
          radiusX={220}
          radiusY={70}
          tiltAngle={330}
          duration={25}
          items={orbitingLogos}
          centerElement={centerElement}
        />
      </div>
    </section>
  );
}
