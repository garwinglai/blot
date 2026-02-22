"use client";

import { useState } from "react";
import { ChevronRightIcon, ChevronUpIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/Button";
import { useExecuteBlotAction } from "@/hooks";
import ThinkingIndicator from "../../ChatMessage/ThinkingIndicator";
import DraftSummary from "./DraftSummary";

export default function CampaignDraftApprovalCard({ pendingAction, onSuccess, onReject, conversationId }) {
  const { execute, isExecuting, error, data } = useExecuteBlotAction(conversationId);
  const [warningsExpanded, setWarningsExpanded] = useState(false);
  const [isExpanded, setIsExpanded] = useState(true);

  const handleApprove = async () => {
    const result = await execute(pendingAction);
    if (result) onSuccess?.(result);
  };

  const summary = pendingAction?.payload?.draft_summary;
  const title = summary?.campaign_name || "Campaign draft";

  if (isExecuting) {
    return (
      <div className="mt-2">
        <ThinkingIndicator step="Generating creative batch..." />
      </div>
    );
  }

  if (data) {
    return (
      <div className="mt-2 rounded-lg border border-grape/40 bg-grape/10 px-3 py-2 text-xs text-ink">
        Done.
      </div>
    );
  }

  const ActionButtons = () => (
    <div className="flex items-center gap-3 shrink-0">
      {error && <p className="text-xs text-apricot truncate max-w-[120px]">{error}</p>}
      <Button variant="ghost" size="sm" onClick={onReject} disabled={isExecuting}>
        Reject
      </Button>
      <Button variant="primary" size="sm" onClick={handleApprove} loading={isExecuting} disabled={isExecuting}>
        Approve
      </Button>
    </div>
  );

  if (!isExpanded) {
    return (
      <div className="mt-3 rounded-xl border border-ink/15 bg-paper overflow-hidden shadow-sm">
        <div className="px-5 py-3 flex items-center justify-between gap-4 border-b border-slate/10">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <h3 className="text-base font-semibold text-ink truncate">{title}</h3>
            <button
              type="button"
              onClick={() => setIsExpanded(true)}
              className="p-1 rounded hover:bg-slate/10 text-slate/70 hover:text-ink shrink-0"
              aria-label="Expand draft details"
            >
              <ChevronRightIcon className="w-4 h-4" />
            </button>
          </div>
          <ActionButtons />
        </div>
      </div>
    );
  }

  return (
    <div className="mt-3 rounded-xl border border-ink/15 bg-paper overflow-hidden shadow-sm">
      <div className="relative">
        <button
          type="button"
          onClick={() => setIsExpanded(false)}
          className="absolute top-4 right-5 p-1 rounded hover:bg-slate/10 text-slate/70 hover:text-ink z-10"
          aria-label="Collapse draft"
        >
          <ChevronUpIcon className="w-4 h-4" />
        </button>
        <DraftSummary
          summary={summary}
          reason={pendingAction?.reason}
          warningsExpanded={warningsExpanded}
          onToggleWarnings={() => setWarningsExpanded((e) => !e)}
        />
      </div>
      <div className="px-5 py-4 border-t border-slate/20 bg-slate/[0.04]">
        <ActionButtons />
      </div>
    </div>
  );
}
