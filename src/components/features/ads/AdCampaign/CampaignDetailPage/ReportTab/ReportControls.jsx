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
export default function ReportControls({ running, onReanalyze, hasReport, lastAnalyzed }) {
  return (
    <div className="flex items-center gap-3">
      {hasReport && !running && lastAnalyzed && (
        <span className="text-[12px] text-slate">
          Last analyzed: <span className="text-ink/70">{formatRelative(new Date(lastAnalyzed))}</span>
        </span>
      )}
      <motion.div
        animate={{ backgroundPositionX: ["100%", "0%"], backgroundPositionY: ["0%", "100%"] }}
        transition={{ duration: running ? 1.4 : 3.5, repeat: Infinity, ease: "linear" }}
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
          disabled={running}
          aria-busy={running}
          className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[12px] font-medium transition-colors disabled:cursor-wait ${
            running ? "bg-paper text-ink" : "bg-coal text-cream hover:bg-paper hover:text-ink"
          }`}
        >
          <ArrowPathIcon className={`w-3.5 h-3.5 ${running ? "animate-spin" : ""}`} />
          {running ? "Analyzing..." : hasReport ? "Reanalyze" : "Analyze"}
        </button>
      </motion.div>
    </div>
  );
}
