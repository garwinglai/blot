"use client";

import { GlowEffect } from "@/components/ui";
import { GLOW_COLORS } from "@/constants/glowColors";

/**
 * The glass pill that rides the chat input's image row — the chrome, with nothing said about what
 * it opens.
 *
 * There are two of these now (the campaign draft, and the landing-page analysis) and there will
 * not be many more: this row is above the composer, which is the most expensive space in the
 * product, and every pill on it is a tax on the one that matters. What it earns by being shared is
 * that the two cannot drift — the ring, the blink, the resting state and the hover reveal are one
 * decision made once, not two that look the same today.
 *
 * ⚠️ THE BLINK IS A ONE-TIME INVITATION, NOT A PERMANENT STATE. `viewed` retires it to a
 * hover-only reveal for good (persisted per conversation by the caller). A pill that keeps
 * pulsing after it has been opened is an unread badge that can never be cleared, and the owner
 * learns to stop seeing the row.
 */
export default function ComposerPill({ icon: Icon, label, badge = null, onClick, viewed = false, ariaLabel }) {
  // Theme-aware via CSS custom properties — no isDark branch, so nothing here
  // can differ between the server render and hydration. See constants/glowColors.
  const glowColors = GLOW_COLORS;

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
        className="relative inline-flex items-center gap-2 px-4 py-2 text-[12px] font-medium text-ink bg-paper/60 backdrop-blur-md border border-ink/10 rounded-2xl shadow-sm hover:bg-paper/75 transition-colors whitespace-nowrap"
        aria-label={ariaLabel || label}
      >
        <Icon className="w-3.5 h-3.5 shrink-0" />
        <span>{label}</span>
        {/* ⚠️ THE ONLY DISCLOSURE THAT CANNOT BE DROPPED. Blot is handed the age of a reused page
            read in its build note and has skipped it three times running — it relays the page
            findings and treats provenance as noise. Rendered here it is not a sentence anyone
            chooses to write. Quiet by design: a fact the eye picks up, not a warning. */}
        {badge && (
          <span className="shrink-0 text-[11px] font-normal tabular-nums text-ink/45">{badge}</span>
        )}
      </button>
    </div>
  );
}
