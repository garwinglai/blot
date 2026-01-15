"use client";

import { DottedGlowBackground } from "@/components/ui/DottedGlowBackground";
import { AuroraText } from "@/components/ui/AuroraText";

/**
 * Tagline - Bold manifesto section with dotted glow background
 * Creates breathing room between Blottie-heavy sections
 */
export default function Tagline() {
  return (
    <section className="relative py-24 overflow-hidden bg-ink">
      {/* Top fade - paper fading into ink */}
      <div
        className="absolute inset-x-0 top-0 h-16 z-20 pointer-events-none"
        style={{
          background: "linear-gradient(to bottom, var(--color-paper) 0%, transparent 100%)",
        }}
      />

      {/* Bottom fade - ink fading into paper */}
      <div
        className="absolute inset-x-0 bottom-0 h-16 z-20 pointer-events-none"
        style={{
          background: "linear-gradient(to top, var(--color-paper) 0%, transparent 100%)",
        }}
      />

      {/* Dotted glow background - edge to edge, paper dots on ink bg */}
      <DottedGlowBackground
        gap={16}
        radius={1.5}
        color="rgba(250, 248, 245, 0.3)"
        glowColor="rgba(121, 93, 165, 0.6)"
        opacity={0.6}
        speedMin={0.3}
        speedMax={0.8}
        speedScale={0.6}
      />

      {/* Content */}
      <div className="relative z-10 max-w-4xl mx-auto text-center px-6">
        <p className="text-4xl md:text-5xl lg:text-6xl font-semibold text-paper leading-tight">
          From brand to ad in{" "}
          <AuroraText
            colors={["#795da5", "#F4A798", "#bba8cF", "#F4A798"]}
            speed={0.8}
          >
            minutes
          </AuroraText>
          , not meetings.
        </p>
      </div>
    </section>
  );
}
