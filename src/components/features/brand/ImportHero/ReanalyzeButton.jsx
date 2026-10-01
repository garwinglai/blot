"use client";

import { GlowEffect } from "@/components/ui";
import { GLOW_COLORS } from "@/constants/glowColors";

/**
 * Re-analyze, wearing the composer's rotating rainbow ring. It replaces the kit, so it is the
 * one action on the row that should read as Blot's.
 *
 * The ring is the same build as ComposerPill and AutoAgentChip: the glow fills a layer and a
 * content-box mask punches out the middle, so only the ~2px edge paints.
 */
export default function ReanalyzeButton({ disabled = false, loading = false, className = "" }) {
  return (
    <div className={`relative shrink-0 ${className}`}>
      <div
        className={`pointer-events-none absolute -inset-[1.5px] rounded-[8px] p-[2px] transition-opacity ${disabled ? "opacity-40" : ""}`}
        aria-hidden="true"
        style={{
          WebkitMask: "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
          WebkitMaskComposite: "xor",
          maskComposite: "exclude",
        }}
      >
        <GlowEffect colors={GLOW_COLORS} mode="rotate" blur="none" duration={5} style={{ borderRadius: "8px" }} />
      </div>
      <button
        type="submit"
        disabled={disabled || loading}
        aria-busy={loading || undefined}
        className="relative inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-paper text-[13px] font-medium text-plum hover:bg-plum/[0.08] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60 disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {loading && <span className="w-3 h-3 border border-plum/40 border-t-transparent rounded-full animate-spin shrink-0" />}
        {loading ? "Analyzing" : "Re-analyze"}
      </button>
    </div>
  );
}
