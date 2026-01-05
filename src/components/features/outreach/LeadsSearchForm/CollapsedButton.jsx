"use client";

import { Button, GlowEffect } from "@/components/ui";
import { GLOW_COLORS } from "@/constants/glowColors";

export function CollapsedButton({ showGlow, onClick }) {
  return (
    <div className="relative inline-block">
      {showGlow && (
        <GlowEffect
          colors={GLOW_COLORS}
          mode="rotate"
          blur="medium"
          duration={5}
          className="rounded-lg"
        />
      )}
      <Button variant="secondary" onClick={onClick} className="relative">
        Start a new search
      </Button>
    </div>
  );
}
