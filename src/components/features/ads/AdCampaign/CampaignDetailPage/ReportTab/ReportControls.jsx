"use client";

import { ArrowPathIcon } from "@heroicons/react/24/outline";
import { motion } from "motion/react";
import AnalysisHistoryDropdown from "./AnalysisHistoryDropdown";

/**
 * Report tab control — the analysis-history picker + the Reanalyze button, on one row, rendered in
 * the tabs row by the parent. The picker (left) replaces the old "Last analyzed" label: it lets the
 * owner read any past analysis while the moves column stays live. The button matches the creative
 * tab's Regenerate action: a coal button inside an animated plum→apricot→grape gradient border.
 */
export default function ReportControls({ running, starting = false, refreshing = false, onReanalyze, nudge = false, hasReport, analysisHistory = [], selectedAnalysisId = null, onSelectAnalysis }) {
  // While a chat save is being pulled in, the report is mid-update — block Reanalyze so the
  // owner can't re-read against half-applied state, and say so on the button.
  //
  // ⚠️ `starting` COVERS THE GAP BEFORE `running`. Two billing gates run between the click and the
  // first byte of the stream, and without this the button sat there reading "Reanalyze" through
  // both — a dead click, and a second one right behind it starting a second analysis.
  const busy = running || refreshing || starting;
  const spinning = busy;
  // A save changed the read and Blot pointed the owner here — draw the eye by speeding up our
  // existing brand border animation and adding a subtle scale pulse, until they click (cleared
  // upstream on click or run). No glow — the moving border + gentle pulse is enough.
  const nudging = nudge && !busy;
  const spinDuration = spinning ? 1.4 : nudging ? 2 : 3.5;
  return (
    <div className="flex items-center gap-3">
      {hasReport && !busy && analysisHistory.length > 0 && (
        <AnalysisHistoryDropdown history={analysisHistory} selectedId={selectedAnalysisId} onSelect={onSelectAnalysis} />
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
        className="inline-block rounded-lg"
      >
        <button
          type="button"
          onClick={onReanalyze}
          disabled={busy}
          aria-busy={busy}
          className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-[12px] font-medium transition-colors disabled:cursor-wait ${
            busy ? "bg-paper text-ink" : "bg-coal text-cream hover:bg-paper hover:text-ink"
          }`}
        >
          <ArrowPathIcon className={`w-3.5 h-3.5 ${spinning ? "animate-spin" : ""}`} />
          {/* `starting` reads as "Analyzing..." rather than a word of its own: the gates clear in
              well under a second, and Starting → Analyzing inside that window is a flicker, not
              information. What the owner needs to know is that their click landed. */}
          {running || starting ? "Analyzing..." : refreshing ? "Updating..." : hasReport ? "Reanalyze" : "Analyze"}
        </button>
      </motion.div>
    </div>
  );
}
