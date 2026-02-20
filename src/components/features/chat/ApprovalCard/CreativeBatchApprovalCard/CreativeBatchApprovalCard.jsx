"use client";

import { Button } from "@/components/ui/Button";
import { useExecuteBlotAction } from "@/hooks";

function CreativeList({ label, items }) {
  if (!items?.length) return null;
  return (
    <div className="space-y-0.5">
      <p className="font-medium text-slate/80 text-[11px] uppercase tracking-wide">{label}</p>
      <ul className="space-y-0.5 text-ink text-[11px]">
        {items.map((t, i) => (
          <li key={i} className="border-l-2 border-grape/30 pl-2">{typeof t === "string" ? t : t?.text ?? t}</li>
        ))}
      </ul>
    </div>
  );
}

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
      <div className="px-3 py-2.5 space-y-2 text-xs max-h-64 overflow-y-auto">
        {hasSummary ? (
          <>
            <div className="flex items-center gap-2">
              <p className="font-medium text-ink">Creative batch</p>
              {summary.angle_name && (
                <span className="text-slate/70 text-[10px] px-1.5 py-0.5 rounded bg-slate/20">{summary.angle_name}</span>
              )}
            </div>

            <div className="space-y-2 rounded-md bg-slate/10 px-2.5 py-2">
              {summary.persona_inferred && (
                <p className="text-slate/80 text-[11px] italic">Persona: {summary.persona_inferred}</p>
              )}

              <CreativeList label="Hooks" items={summary.hooks} />
              <CreativeList label="Headlines" items={summary.headlines} />
              <CreativeList label="Primary text" items={summary.primary_text} />
              <CreativeList label="CTAs" items={summary.ctas} />

              {summary.creative_direction_notes && (
                <p className="text-slate/80 text-[11px] pt-0.5">Direction: {summary.creative_direction_notes}</p>
              )}

              {summary.brand_tone_score != null && (
                <p className="text-slate/60 text-[10px]">Brand alignment: {Math.round(summary.brand_tone_score * 100)}%</p>
              )}
            </div>
          </>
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
