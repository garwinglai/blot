"use client";

import { DocumentTextIcon } from "@heroicons/react/24/outline";
import { GlowEffect } from "@/components/ui";
import { GLOW_COLORS, GLOW_COLORS_LIGHT } from "@/constants/glowColors";
import { useTheme } from "@/contexts/ThemeContext";

/**
 * Glass-panel "View Draft" pill shown on the chat input's image row once a
 * campaign exists in this conversation. A rotating-conic GlowEffect border
 * blinks until it is opened, then settles to a hover-only reveal.
 *
 * ⚠️ IT SAYS DRAFT, NOT PLAN. "Plan" was the name of a panel that no longer
 * exists, and it described a document — a thing to read. What this opens is the
 * campaign itself, editable and one button from launching, sitting in the
 * Campaigns panel next to everything already on Meta. Draft is what the rest of
 * the app calls it, so this calls it that too.
 */
export default function ViewPlanPill({ onClick, viewed = false }) {
  const { isDark } = useTheme();
  const glowColors = isDark ? GLOW_COLORS : GLOW_COLORS_LIGHT;

  return (
    <div className="relative group">
      {/* Rotating rainbow clipped to a thin ring: the glow fills this layer,
          but a content-box mask punches out the center so only the ~2px
          border paints. Without the mask the conic gradient bleeds through
          the translucent pill body. */}
      <div
        className={`absolute -inset-[1.5px] rounded-2xl p-[2px] transition-opacity duration-300 ${
          viewed
            ? "opacity-0 group-hover:opacity-100"
            : "animate-plan-pill-blink group-hover:opacity-100"
        }`}
        aria-hidden="true"
        style={{
          WebkitMask:
            "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
          WebkitMaskComposite: "xor",
          maskComposite: "exclude",
        }}
      >
        <GlowEffect
          colors={glowColors}
          mode="rotate"
          blur="none"
          duration={5}
          style={{ borderRadius: "1rem" }}
        />
      </div>
      <button
        type="button"
        onClick={onClick}
        className="relative inline-flex items-center gap-2 px-4 py-2 text-[12px] font-medium text-ink bg-paper/60 backdrop-blur-md border border-ink/10 rounded-2xl shadow-sm hover:bg-paper/75 transition-colors"
        aria-label="View campaign draft"
      >
        <DocumentTextIcon className="w-3.5 h-3.5" />
        <span>View Draft</span>
      </button>
    </div>
  );
}
