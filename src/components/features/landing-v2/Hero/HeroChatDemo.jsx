"use client";

import { useMemo, useState, useEffect } from "react";
import { GlowEffect } from "@/components/ui";
import { GLOW_COLORS } from "@/constants/glowColors";
import { buildFrames } from "./heroChatScript";
import HeroChatLine from "./HeroChatLine";
import HeroChatControls from "./HeroChatControls";

// Matches the platform composer's masked border ring.
const RING_RADIUS = "12px 12px 12px 0";

// Landing-safe replica of the /home chat composer, playing one scripted turn on
// loop: type, @ a product, # an image, send. Decorative — the whole card is a
// single control that opens signup, so the demo never dead-ends.
export default function HeroChatDemo({ onOpenSignup }) {
  const frames = useMemo(() => buildFrames(), []);
  const [index, setIndex] = useState(0);
  const frame = frames[index];

  useEffect(() => {
    const t = setTimeout(() => setIndex((n) => (n + 1) % frames.length), frame.ms);
    return () => clearTimeout(t);
  }, [index, frame.ms, frames.length]);

  return (
    <button
      type="button"
      onClick={onOpenSignup}
      aria-label="Sign up to try Blot"
      className="block w-full text-left"
    >
      <div className="relative" aria-hidden="true">
        <div
          className="pointer-events-none absolute -inset-[1.5px] p-[2px]"
          style={{
            borderRadius: RING_RADIUS,
            WebkitMask:
              "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
            WebkitMaskComposite: "xor",
            maskComposite: "exclude",
          }}
        >
          <GlowEffect
            colors={GLOW_COLORS}
            mode="rotate"
            blur="none"
            duration={5}
            style={{ borderRadius: RING_RADIUS }}
          />
        </div>

        <div
          className="relative border border-slate/50 bg-coal px-5 pt-4 pb-3 shadow-xl shadow-ink/10"
          style={{ borderRadius: RING_RADIUS }}
        >
          <HeroChatLine frame={frame} />
          <HeroChatControls sending={frame.sending} />
        </div>
      </div>
    </button>
  );
}
