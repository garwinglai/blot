"use client";

import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/16/solid";
import { GlowEffect } from "@/components/ui";
import { GLOW_COLORS } from "@/constants/glowColors";

/**
 * The fold toggle, as a small tab that bulges out of the panel's glowing left seam: ">" folds
 * the panel away, "<" brings it back.
 *
 * The glow fills the tab and a fill inset 2px on its outer three sides sits on top, so what
 * shows is a 2px glowing outline. The tab reaches 2px into the panel and its fill covers the
 * seam there, so the tab and the panel read as one shape with no line between them.
 */
export default function GeneratingTab({ open, reduceMotion, onToggle }) {
  const Icon = open ? ChevronRightIcon : ChevronLeftIcon;
  const label = open ? "Collapse" : "Expand";
  return (
    <div className="absolute top-1/2 -translate-y-1/2 -left-4 z-20 h-9 w-[18px] overflow-hidden rounded-l-lg">
      <GlowEffect colors={GLOW_COLORS} mode={reduceMotion ? "static" : "rotate"} blur="none" duration={5} />
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open ? "true" : "false"}
        aria-label={label}
        title={label}
        className="absolute inset-y-[2px] left-[2px] right-0 grid place-items-center rounded-l-[6px] bg-raised text-slate hover:text-ink transition-colors"
      >
        <Icon aria-hidden="true" className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
