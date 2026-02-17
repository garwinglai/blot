"use client";

import { useState } from "react";
import { GlowEffect } from "@/components/ui";
import { GLOW_COLORS } from "@/constants/glowColors";

export default function AutoLayoutButton({ onSelect }) {
  const [isHovered, setIsHovered] = useState(false);

  return (
    <div
      className="absolute top-5 right-6 overflow-visible"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <div className="relative inline-block overflow-visible">
        <div className="absolute inset-0 -m-0.5 rounded-lg pointer-events-none overflow-visible" style={{ zIndex: 0 }}>
          <GlowEffect
            colors={GLOW_COLORS}
            mode="rotate"
            blur="medium"
            duration={isHovered ? 1 : 5}
            scale={isHovered ? 1.08 : 1}
            className="rounded-lg"
          />
        </div>
        <button
          type="button"
          onClick={onSelect}
          className="relative z-10 px-3 py-1.5 text-xs font-medium rounded-lg bg-ink text-paper transition-colors hover:text-paper"
        >
          Auto Layout
        </button>
      </div>
    </div>
  );
}
