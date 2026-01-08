"use client";

import { useState } from "react";
import { Button, GlowEffect } from "@/components/ui";
import { GLOW_COLORS } from "@/constants/glowColors";

export function CollapsedButton({ showGlow, onClick }) {
  const [isHovered, setIsHovered] = useState(false);

  return (
    <div
      className="relative inline-block"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      {showGlow && (
        <GlowEffect
          colors={GLOW_COLORS}
          mode="rotate"
          blur="medium"
          duration={isHovered ? 1 : 5}
          scale={isHovered ? 1.1 : 1}
          className="rounded-lg transition-transform duration-300"
        />
      )}
      <Button variant="secondary" onClick={onClick} className="relative">
        Start a new search
      </Button>
    </div>
  );
}
