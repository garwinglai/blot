"use client";

import { Button, GlowEffect } from "@/components/ui";

const GLOW_COLORS = ["#795da5", "#bba8cF", "#F4A798", "#795da5"];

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
