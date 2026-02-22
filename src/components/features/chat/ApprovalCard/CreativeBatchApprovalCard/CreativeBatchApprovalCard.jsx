"use client";

import { useState, useEffect } from "react";
import { Button } from "@/components/ui/Button";
import { useExecuteBlotAction } from "@/hooks";
import CopySelectionPanel from "./CopySelectionPanel";
import CreativeBatchFeedPreview from "./CreativeBatchFeedPreview";

function getSelectedSummary(summary, selections) {
  if (!summary) return summary;
  const pt = summary.primary_text || [];
  const hl = summary.headlines || [];
  const ct = summary.ctas || [];
  const pi = Math.max(0, Math.min(selections.primaryIndex ?? 0, pt.length - 1));
  const hi = Math.max(0, Math.min(selections.headlineIndex ?? 0, hl.length - 1));
  const ci = Math.max(0, Math.min(selections.ctaIndex ?? 0, ct.length - 1));
  const toText = (x) => (typeof x === "string" ? x : x?.text ?? "");
  return {
    ...summary,
    primary_text: [pt[pi]].map(toText).filter(Boolean),
    headlines: [hl[hi]].map(toText).filter(Boolean),
    ctas: [ct[ci]].map(toText).filter(Boolean),
  };
}

export default function CreativeBatchApprovalCard({ pendingAction, onSuccess, onReject, onRegenerateSuccess, conversationId }) {
  const { execute, isExecuting, error, data } = useExecuteBlotAction(conversationId);
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [regenerateError, setRegenerateError] = useState(null);
  const summary = pendingAction?.payload?.creative_batch_summary;
  const draftId = pendingAction?.payload?.draft_id;
  const hasSummary = summary && typeof summary === "object";

  const [selections, setSelections] = useState({
    primaryIndex: 0,
    headlineIndex: 0,
    ctaIndex: 0,
  });

  const experimentId = pendingAction?.payload?.experiment_id;
  useEffect(() => {
    setSelections({ primaryIndex: 0, headlineIndex: 0, ctaIndex: 0 });
  }, [experimentId]);

  const handleApprove = async () => {
    const resolved = getSelectedSummary(summary, selections);
    const action = {
      ...pendingAction,
      payload: { ...pendingAction.payload, creative_batch_summary: resolved },
    };
    const result = await execute(action);
    if (result) onSuccess?.(result);
  };

  const handleRegenerate = async () => {
    if (!draftId || !onRegenerateSuccess) return;
    setIsRegenerating(true);
    setRegenerateError(null);
    try {
      const res = await fetch("/api/creative-batch/regenerate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ draft_id: draftId }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setRegenerateError(json.error || "Regeneration failed");
        return;
      }
      if (json.pending_action) onRegenerateSuccess(json.pending_action);
    } catch (err) {
      setRegenerateError(err.message || "Regeneration failed");
    } finally {
      setIsRegenerating(false);
    }
  };

  if (data) {
    return (
      <div className="mt-2 rounded-lg border border-grape/40 bg-grape/10 px-3 py-2 text-xs text-ink">
        Done. Creative batch approved.
      </div>
    );
  }

  return (
    <div className="mt-2 rounded-lg border border-slate/20 bg-slate/5 overflow-hidden">
      <div className="px-3 py-2.5">
        {hasSummary ? (
          <div className="flex gap-4 max-h-80">
            <div className="flex-1 min-w-0 overflow-y-auto text-xs">
              <CopySelectionPanel
                summary={summary}
                selections={selections}
                onSelectionChange={setSelections}
                onRegenerate={handleRegenerate}
                isRegenerating={isRegenerating}
                hasRegen={Boolean(draftId && onRegenerateSuccess)}
              />
            </div>
            <CreativeBatchFeedPreview summary={summary} selections={selections} />
          </div>
        ) : (
          <p className="text-slate text-xs">Review creative batch</p>
        )}
      </div>
      <div className="px-3 py-2 flex flex-wrap justify-between items-center gap-2 border-t border-slate/15 bg-slate/5">
        <div className="flex gap-1.5">
          <Button variant="ghost" size="sm" className="!px-2 !py-1 !text-xs" onClick={onReject} disabled={isExecuting || isRegenerating}>
            Reject
          </Button>
        </div>
        <Button
          variant="primary"
          size="sm"
          className="!px-2 !py-1 !text-xs"
          onClick={handleApprove}
          loading={isExecuting}
          disabled={isExecuting || isRegenerating}
        >
          Move onto creatives
        </Button>
      </div>
      {(error || regenerateError) && (
        <p className="px-3 pb-2 text-[11px] text-apricot">{error || regenerateError}</p>
      )}
    </div>
  );
}
