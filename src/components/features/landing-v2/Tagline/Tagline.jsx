"use client";

import { DottedGlowBackground } from "@/components/ui/DottedGlowBackground";
import { AuroraText } from "@/components/ui/AuroraText";

export default function TaglineV2() {
  return (
    <section className="relative py-16 md:py-24 overflow-hidden bg-coal">
      <div
        className="absolute inset-x-0 top-0 h-16 z-20 pointer-events-none"
        style={{
          background: "linear-gradient(to bottom, var(--color-paper) 0%, transparent 100%)",
        }}
      />

      <div
        className="absolute inset-x-0 bottom-0 h-16 z-20 pointer-events-none"
        style={{
          background: "linear-gradient(to top, var(--color-paper) 0%, transparent 100%)",
        }}
      />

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

      <div className="relative z-10 max-w-4xl mx-auto text-center px-6">
        <p className="text-3xl md:text-4xl lg:text-5xl font-semibold text-cream leading-tight">
          Stop wasting time.
          <br className="hidden md:inline" />
          {/* The aurora falls on the SECOND claim on purpose. "Stop wasting
              time" is the cost you already pay; "Start making money" is the
              reason to act, and the reason to act is what should move. */}
          <AuroraText colors={["#795da5", "#F4A798", "#bba8cF", "#F4A798"]} speed={0.8}>
            Start making money
          </AuroraText>
        </p>
      </div>
    </section>
  );
}
