"use client";

import { useState } from "react";
import { ChevronRightIcon, ChevronUpIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/Button";
import { useExecuteBlotAction } from "@/hooks";
import { recommendAwarenessLevel } from "@/playbooks/awarenessDirectionPlaybook";
import { getBudgetTier } from "@/lib/ads/business/tiers";
import ThinkingIndicator from "../../ChatMessage/ThinkingIndicator";
import { AwarenessDirectionChoice } from "../../AwarenessDirectionChoice";
import DraftReasonsBlock from "./DraftReasonsBlock";
import DraftSummary from "./DraftSummary";

export default function CampaignDraftApprovalCard({ pendingAction, onSuccess, onReject, conversationId }) {
  const { execute, isExecuting, error, data } = useExecuteBlotAction(conversationId);
  const [isExpanded, setIsExpanded] = useState(true);
  const [showAwarenessStep, setShowAwarenessStep] = useState(false);

  const handleApprove = async (awarenessLevel = null) => {
    const action = awarenessLevel
      ? { ...pendingAction, payload: { ...pendingAction.payload, awareness_level: awarenessLevel } }
      : pendingAction;
    const result = await execute(action);
    if (result) onSuccess?.(result);
  };

  const handleAwarenessConfirm = (level) => {
    setShowAwarenessStep(false);
    handleApprove(level);
  };

  const summary = pendingAction?.payload?.draft_summary;
  const title = summary?.campaign_name || "Campaign draft";
  const tier = summary?.budget_tier ?? getBudgetTier(summary?.budget_total_cents || 0);
  const recommended = recommendAwarenessLevel({
    isColdStart: summary?.is_cold_start,
    objective: summary?.objective_raw,
    tier,
  });

  if (isExecuting) {
    return (
      <div className="mt-2">
        <ThinkingIndicator step="Generating creative batch..." />
      </div>
    );
  }

  if (data) {
    return (
      <div className="mt-2 rounded-lg border border-slate/10 bg-slate/5 px-3 py-2 text-sm text-slate">
        Done.
      </div>
    );
  }

  const ActionButtons = () => (
    <div className="flex items-center gap-3 shrink-0">
      {error && <p className="text-sm text-apricot truncate max-w-[140px]">{error}</p>}
      <Button variant="ghost" size="sm" onClick={onReject} disabled={isExecuting}>
        Reject
      </Button>
      {!showAwarenessStep && (
        <Button variant="primary" size="sm" onClick={() => setShowAwarenessStep(true)} disabled={isExecuting}>
          Continue to creatives
        </Button>
      )}
    </div>
  );

  if (!isExpanded && !showAwarenessStep) {
    return (
      <div className="mt-3">
        <DraftReasonsBlock summary={summary} />
        <div className="rounded-lg border border-slate/10 bg-paper overflow-hidden">
          <div className="px-5 py-3 flex items-center justify-between gap-4 border-b border-slate/10">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <div className="min-w-0 flex-1">
                <h3 className="text-base font-semibold text-ink truncate">{title}</h3>
              </div>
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
      </div>
    );
  }

  return (
    <div className="mt-3">
      <DraftReasonsBlock summary={summary} />
      <div className="rounded-lg border border-slate/10 bg-paper overflow-hidden">
        <div className="relative">
          <button
            type="button"
            onClick={() => setIsExpanded(false)}
            className="absolute top-4 right-5 p-1 rounded hover:bg-slate/10 text-slate/70 hover:text-ink z-10"
            aria-label="Collapse draft"
          >
            <ChevronUpIcon className="w-4 h-4" />
          </button>
          <DraftSummary summary={summary} />
        </div>
        {showAwarenessStep && (
          <div className="px-5 py-4 border-t border-slate/10 bg-slate/5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[15px] font-medium text-ink">
                What direction do you want these ads to go?
              </p>
              <button
                type="button"
                onClick={() => setShowAwarenessStep(false)}
                className="text-sm text-slate hover:text-ink transition-colors"
              >
                Back
              </button>
            </div>
            <p className="text-[13px] text-slate leading-snug">{recommended.reason}</p>
            <AwarenessDirectionChoice
              recommendedId={recommended.level}
              onSelect={handleAwarenessConfirm}
              disabled={isExecuting}
            />
          </div>
        )}
        <div className="px-5 py-4 border-t border-slate/10 bg-slate/5">
          <ActionButtons />
        </div>
      </div>
    </div>
  );
}
