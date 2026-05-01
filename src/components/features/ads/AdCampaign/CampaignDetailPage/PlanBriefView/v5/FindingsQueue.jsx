"use client";

import { useV5Analyzer } from "@/hooks/plan";
import FindingsQueueEmpty from "./FindingsQueueEmpty";
import FindingCard from "./FindingCard";

// Phase F findings + recommendations queue (master §10/§11/§20). Manual
// "Run analyzer" button calls /api/campaigns/[id]/analyzer which mirrors
// the cron path. Empty state stays — analyzer also runs daily.
export default function FindingsQueue({ metaCampaignId }) {
  const { result, isRunning, error, run } = useV5Analyzer(metaCampaignId);
  const findings = result?.findings || [];
  const conflicts = result?.conflicts || [];

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[12px] text-ink/65">
          {result
            ? `${findings.length} finding${findings.length === 1 ? "" : "s"}${conflicts.length ? ` · ${conflicts.length} conflict` : ""}`
            : "Trigger an analyzer pass to surface live findings."}
        </p>
        <button
          type="button"
          onClick={run}
          disabled={!metaCampaignId || isRunning}
          className="text-[12px] font-medium text-plum hover:text-plum/80 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isRunning ? "Running…" : result ? "Run again" : "Run analyzer"}
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-apricot/30 bg-apricot/8 px-4 py-3 text-[12px] text-ink/80">
          {error}
        </div>
      )}

      {!result && !error && <FindingsQueueEmpty />}

      {result && findings.length === 0 && (
        <div className="rounded-xl border border-slate/15 border-dashed bg-paper px-4 py-3">
          <p className="text-[12px] text-ink/65">Analyzer ran clean — no branches fired.</p>
        </div>
      )}

      {findings.map((f) => (
        <FindingCard key={f.stable_id} finding={f} />
      ))}
    </div>
  );
}
