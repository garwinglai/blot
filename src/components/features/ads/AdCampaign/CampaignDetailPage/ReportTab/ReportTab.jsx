"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowPathIcon } from "@heroicons/react/24/outline";
import ReportAnalysis from "./ReportAnalysis";
import ReportActions from "./ReportActions";
import { ReportEmpty, ReportLoading, formatRelative } from "./ReportStates";

/**
 * Report tab — the on-demand analysis surface. Two columns: the analysis (left)
 * and the recommended actions (right). Data comes from useCampaignHealth in the
 * parent (health + diagnoses + actions); this tab can also (re)run the analyzer
 * via POST /api/campaigns/[id]/report and refresh.
 */
export default function ReportTab({ campaign, campaignId, health, diagnoses = [], actions = [], onRefresh }) {
  const [running, setRunning] = useState(false);
  const [error, setError] = useState(null);
  const autoRan = useRef(false);

  async function runReport() {
    if (!campaignId) return;
    setRunning(true);
    setError(null);
    try {
      const res = await fetch(`/api/campaigns/${campaignId}/report`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Analysis failed");
      if (data.ok === false && data.error) setError(data.error);
      await onRefresh?.();
    } catch (e) {
      setError(e.message);
    } finally {
      setRunning(false);
    }
  }

  // First visit with no report yet → pull up the campaign and analyze once.
  useEffect(() => {
    if (!health && !autoRan.current && campaignId) {
      autoRan.current = true;
      runReport();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [health, campaignId]);

  if (!health && running) return <ReportLoading />;
  if (!health) return <ReportEmpty onRun={runReport} error={error} running={running} />;

  return (
    <div className="max-w-5xl mx-auto pb-12">
      <div className="flex items-center justify-between py-4">
        <p className="text-[12px] text-slate/60">
          Analyzed <span className="text-ink/80">{health.computed_at ? formatRelative(new Date(health.computed_at)) : "just now"}</span>
        </p>
        <button
          type="button"
          onClick={runReport}
          disabled={running}
          className="inline-flex items-center gap-1.5 text-[12px] font-medium text-plum bg-plum/10 hover:bg-plum/15 transition-colors px-2.5 py-1 rounded-md disabled:opacity-60"
        >
          <ArrowPathIcon className={`w-3.5 h-3.5 ${running ? "animate-spin" : ""}`} />
          {running ? "Analyzing..." : "Reanalyze"}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1.4fr_1fr] gap-8 lg:gap-10">
        <ReportAnalysis health={health} diagnoses={diagnoses} />
        <ReportActions actions={actions} campaignId={campaignId} onRefresh={onRefresh} />
      </div>

      {error && <p className="text-[12px] text-apricot mt-4">{error}</p>}
    </div>
  );
}
