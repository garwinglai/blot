"use client";

import { useV5Analyzer, useV5AnalyzerSnapshot } from "@/hooks/plan";
import FindingsQueueEmpty from "./FindingsQueueEmpty";
import FindingCard from "./FindingCard";
import PerAdFindingsPanel from "./PerAdFindingsPanel";
import ConflictCard from "./ConflictCard";
import PlanInputDriftBanner from "./PlanInputDriftBanner";

// Phase F findings + recommendations queue (master §20). The "Run analyzer"
// button hits /api/campaigns/[id]/analyzer (or ?plan_id=<uuid> pre-push).
// "Run synthetic test" forces a deterministic hook_failure firing path
// without writing to the DB — for UI verification before live campaigns.
export default function FindingsQueue({ metaCampaignId, planId }) {
  const { result, isRunning, error, run } = useV5Analyzer({ metaCampaignId, planId });
  const snapshot = useV5AnalyzerSnapshot(metaCampaignId);

  // Manual run (result) takes precedence over persisted snapshot — fresh
  // data is more useful when the user explicitly asked for it.
  const allFindings = result?.findings || snapshot.findings || [];
  const driftFinding = allFindings.find((f) => f.branch_id === "input_drift");
  const findings = allFindings.filter((f) => f.branch_id !== "input_drift");
  const perAdFindings = result?.per_ad_findings || snapshot.perAdFindings || [];
  const conflicts = result?.conflict_findings || result?.conflicts || snapshot.conflicts || [];
  const isSynthetic = !!result?.synthetic;
  const canRunReal = !!metaCampaignId;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[12px] text-ink/65">
          {result
            ? `${findings.length} finding${findings.length === 1 ? "" : "s"}${perAdFindings.length ? ` · ${perAdFindings.length} per-ad` : ""}${conflicts.length ? ` · ${conflicts.length} conflict` : ""}${isSynthetic ? " · synthetic" : ""}`
            : canRunReal
              ? "Trigger an analyzer pass to surface live findings."
              : "Run a synthetic test to preview how findings will render."}
        </p>
        <div className="flex items-center gap-3">
          {canRunReal && (
            <button
              type="button"
              onClick={() => run()}
              disabled={isRunning}
              className="text-[12px] font-medium text-plum hover:text-plum/80 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isRunning && !isSynthetic ? "Running…" : result && !isSynthetic ? "Run again" : "Run analyzer"}
            </button>
          )}
          <button
            type="button"
            onClick={() => run({ inject: "hook_failure" })}
            disabled={isRunning || (!metaCampaignId && !planId)}
            className="text-[12px] font-medium text-ink/55 hover:text-ink/80 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isRunning && isSynthetic ? "Running…" : "Synthetic: hook"}
          </button>
          <button
            type="button"
            onClick={() => run({ inject: "per_ad_signals" })}
            disabled={isRunning || (!metaCampaignId && !planId)}
            className="text-[12px] font-medium text-ink/55 hover:text-ink/80 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Synthetic: per-ad
          </button>
          <button
            type="button"
            onClick={() => run({ inject: "conflict_demo" })}
            disabled={isRunning || (!metaCampaignId && !planId)}
            className="text-[12px] font-medium text-ink/55 hover:text-ink/80 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Synthetic: conflict
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-apricot/30 bg-apricot/8 px-4 py-3 text-[12px] text-coal/80">
          {error}
        </div>
      )}

      {!result && !error && <FindingsQueueEmpty />}

      {result && findings.length === 0 && (
        <div className="rounded-xl border border-slate/15 border-dashed bg-paper px-4 py-3">
          <p className="text-[12px] text-ink/65">Analyzer ran clean — no branches fired.</p>
        </div>
      )}

      {driftFinding && <PlanInputDriftBanner driftFinding={driftFinding} />}

      {findings.map((f) => (
        <FindingCard key={f.stable_id} finding={f} />
      ))}

      {conflicts.map((c) => (
        <ConflictCard key={c.stable_id || c.type} conflict={c} />
      ))}

      <PerAdFindingsPanel perAdFindings={perAdFindings} />
    </div>
  );
}
