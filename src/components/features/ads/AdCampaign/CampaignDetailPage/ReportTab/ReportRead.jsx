"use client";

import { InformationCircleIcon } from "@heroicons/react/24/outline";
import Tooltip from "@/components/ui/Tooltip";
import ReportSummary from "./ReportSummary";

const VERDICT = {
  healthy: { label: "On track", dot: "bg-emerald-500", text: "text-emerald-600", tip: "Working and efficient. No action needed right now." },
  watch: { label: "Watching", dot: "bg-amber-400", text: "text-amber-600", tip: "Fine for now, but something is drifting or concentrated. Worth keeping an eye on." },
  warning: { label: "Needs attention", dot: "bg-apricot", text: "text-apricot", tip: "A real problem is dragging performance. Act on it soon." },
  critical: { label: "Action needed", dot: "bg-red-500", text: "text-red-600", tip: "Hard failure. Losing money, or Meta stopped or rejected delivery." },
  unknown: { label: "Still reading", dot: "bg-slate", text: "text-slate", tip: "Not enough data yet, or the analysis didn't finish. Try Reanalyze." },
};

/**
 * Layer 1 — the Overview. The verdict as a status chip (hover for what it means)
 * and the structured markdown read of how the campaign is doing. The model writes
 * the read and chooses its structure; reading text sits on ink so it's legible.
 */
export default function ReportRead({ health }) {
  const s = health?.signals || {};
  const verdict = VERDICT[health?.compositeHealth] || VERDICT.unknown;
  const econ = s.break_even || {};
  const summary = econ.summary || econ.headline || null;
  const isRevenue = econ.revenue !== false;

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[18px] font-semibold text-ink tracking-tight">Overview</h2>
        <Tooltip label={verdict.tip} className="shrink-0 cursor-help items-center gap-1.5">
          <span className={`w-2 h-2 rounded-full ${verdict.dot}`} aria-hidden="true" />
          <span className={`text-[12px] font-medium ${verdict.text}`}>{verdict.label}</span>
          <InformationCircleIcon className="w-3.5 h-3.5 text-slate" aria-hidden="true" />
        </Tooltip>
      </div>

      <ReportSummary text={summary} />
      {isRevenue && econ.margin_known === false && (
        <p className="text-[12px] text-slate mt-3">Judged on return on ad spend. Add your product margin to grade true profit.</p>
      )}
    </div>
  );
}
