"use client";

import { Button } from "@/components/ui/Button";
import { useExecuteBlotAction } from "@/hooks";
import CreativeBatchSummary from "./CreativeBatchSummary";

export default function CreativeBatchApprovalCard({ pendingAction, onSuccess, onReject, conversationId }) {
  const { execute, isExecuting, error, data } = useExecuteBlotAction(conversationId);
  const summary = pendingAction?.payload?.creative_batch_summary;
  const hasSummary = summary && typeof summary === "object";

  const handleApprove = async () => {
    const result = await execute(pendingAction);
    if (result) onSuccess?.(result);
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
      <div className="px-3 py-2.5 space-y-2 text-xs max-h-96 overflow-y-auto">
        {hasSummary ? (
          <CreativeBatchSummary summary={summary} reason={pendingAction?.reason} />
        ) : (
          <p className="text-slate">Review creative batch</p>
        )}
      </div>
      <div className="px-3 py-2 flex justify-end gap-1.5 border-t border-slate/15 bg-slate/5">
        <Button variant="ghost" size="sm" className="!px-2 !py-1 !text-xs" onClick={onReject} disabled={isExecuting}>
          Reject
        </Button>
        <Button variant="primary" size="sm" className="!px-2 !py-1 !text-xs" onClick={handleApprove} loading={isExecuting} disabled={isExecuting}>
          Approve
        </Button>
      </div>
      {error && <p className="px-3 pb-2 text-[11px] text-apricot">{error}</p>}
    </div>
  );
}
