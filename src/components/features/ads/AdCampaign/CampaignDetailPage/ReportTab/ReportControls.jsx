"use client";

import { ArrowPathIcon } from "@heroicons/react/24/outline";
import { motion } from "motion/react";
import { formatRelative } from "./ReportStates";

/**
 * Report tab control — "Last analyzed" timestamp + the Reanalyze button, on one row,
 * rendered in the tabs row by the parent. The button matches the creative tab's Regenerate
 * action: a coal pill inside an animated plum→apricot→grape gradient border (faster while
 * analyzing). This is the one control that affects the whole report.
 */
export default function ReportControls({ running, refreshing = false, onReanalyze, nudge = false, hasReport, lastAnalyzed }) {
  // While a chat save is being pulled in, the report is mid-update — block Reanalyze so the
  // owner can't re-read against half-applied state, and say so on the button.
  const busy = running || refreshing;
  const spinning = running || refreshing;
  // A save changed the read and Blot pointed the owner here — draw the eye by speeding up our
  // existing brand border animation and adding a subtle scale pulse, until they click (cleared
  // upstream on click or run). No glow — the moving border + gentle pulse is enough.
  const nudging = nudge && !busy;
  const spinDuration = spinning ? 1.4 : nudging ? 2 : 3.5;
  return (
    <div className="flex items-center gap-3">
      {hasReport && !busy && lastAnalyzed && (
        <span className="text-[12px] text-slate">
          Last analyzed: <span className="text-ink/70">{formatRelative(new Date(lastAnalyzed))}</span>
        </span>
      )}
      <motion.div
        animate={{
          backgroundPositionX: ["100%", "0%"],
          backgroundPositionY: ["0%", "100%"],
          scale: nudging ? [1, 1.02, 1] : 1,
        }}
        transition={{
          backgroundPositionX: { duration: spinDuration, repeat: Infinity, ease: "linear" },
          backgroundPositionY: { duration: spinDuration, repeat: Infinity, ease: "linear" },
          scale: { duration: 1.6, repeat: nudging ? Infinity : 0, ease: "easeInOut" },
        }}
        style={{
          background:
            "linear-gradient(225deg, var(--color-plum) 0%, var(--color-apricot) 25%, var(--color-grape) 50%, var(--color-apricot) 75%, var(--color-plum) 100%)",
          backgroundSize: "300% 300%",
          padding: "2px",
        }}
        className="inline-block rounded-full"
      >
        <button
          type="button"
          onClick={onReanalyze}
          disabled={busy}
          aria-busy={busy}
          className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[12px] font-medium transition-colors disabled:cursor-wait ${
            busy ? "bg-paper text-ink" : "bg-coal text-cream hover:bg-paper hover:text-ink"
          }`}
        >
          <ArrowPathIcon className={`w-3.5 h-3.5 ${spinning ? "animate-spin" : ""}`} />
          {running ? "Analyzing..." : refreshing ? "Updating..." : hasReport ? "Reanalyze" : "Analyze"}
        </button>
      </motion.div>
    </div>
  );
}
