"use client";

import { useState } from "react";
import ReactMarkdown from "react-markdown";
import { Button } from "@/components/ui/Button";
import { useExecuteBlotAction } from "@/hooks";
import ImageRequestApprovalCard from "./ImageRequestApprovalCard";
import CampaignDraftApprovalCard from "./CampaignDraftApprovalCard";
import CreativeBatchApprovalCard from "./CreativeBatchApprovalCard";
import ImageTextSelectionCard from "./ImageTextSelectionCard";
import FinalReviewCard from "./FinalReviewCard";

function getActionLabel(action, payload) {
  switch (action) {
    case "create_campaign":
      return `Create campaign${payload?.name ? ` "${payload.name}"` : ""}`;
    case "approve_campaign_draft":
      return "Confirm campaign draft";
    case "approve_creative_batch":
      return "Approve creative batch";
    case "approve_image_text_layout":
      return "Image text & layout";
    case "approve_final_review":
      return "Final review";
    case "duplicate_campaign":
      return `Duplicate campaign`;
    case "update_campaign":
      return `Update campaign`;
    case "push_campaign":
      return "Push campaign live";
    case "approve_image_prompt":
      return "Generate ad with approved prompt";
    case "approve_image_request":
      return "Approve image request";
    default:
      return "Campaign action";
  }
}

export default function ApprovalCard({ pendingAction, onSuccess, onReject, onRegenerateSuccess, conversationId }) {
  const { execute, isExecuting, error, data } = useExecuteBlotAction(conversationId);
  const [rejected, setRejected] = useState(false);

  if (!pendingAction?.action || !pendingAction?.payload) return null;
  if (rejected) return null;

  if (pendingAction.action === "approve_image_request") {
    return (
      <ImageRequestApprovalCard
        pendingAction={pendingAction}
        onSuccess={onSuccess}
        onReject={onReject}
        conversationId={conversationId}
      />
    );
  }

  if (pendingAction.action === "approve_campaign_draft") {
    return (
      <CampaignDraftApprovalCard
        pendingAction={pendingAction}
        onSuccess={onSuccess}
        onReject={onReject}
        conversationId={conversationId}
      />
    );
  }

  if (pendingAction.action === "approve_creative_batch") {
    return (
      <CreativeBatchApprovalCard
        pendingAction={pendingAction}
        onSuccess={onSuccess}
        onReject={onReject}
        onRegenerateSuccess={onRegenerateSuccess}
        conversationId={conversationId}
      />
    );
  }

  if (pendingAction.action === "approve_image_text_layout") {
    return (
      <ImageTextSelectionCard
        pendingAction={pendingAction}
        onSuccess={onSuccess}
        onReject={onReject}
        conversationId={conversationId}
      />
    );
  }

  if (pendingAction.action === "approve_final_review") {
    return (
      <FinalReviewCard
        pendingAction={pendingAction}
        onSuccess={onSuccess}
        onReject={onReject}
      />
    );
  }

  const label = getActionLabel(pendingAction.action, pendingAction.payload);
  const reason = pendingAction.reason || "User approved.";

  const handleApprove = async () => {
    const result = await execute(pendingAction);
    if (result) onSuccess?.(result);
  };

  const handleReject = () => {
    setRejected(true);
    onReject?.();
  };

  if (data) {
    return (
      <div className="mt-2 rounded-lg border border-grape/40 bg-grape/10 px-3 py-2 text-xs text-ink">
        {pendingAction.action === "approve_image_prompt" && data.display_markdown ? (
          <div className="[&_img]:max-h-48 [&_img]:rounded-lg [&_img]:my-1">
            <ReactMarkdown>{data.display_markdown}</ReactMarkdown>
          </div>
        ) : (
          <span className="text-ink">Done.</span>
        )}
      </div>
    );
  }

  return (
    <div className="mt-2 rounded-lg border border-ink/20 bg-paper px-3 py-2 text-xs overflow-hidden">
      <div className="-mx-3 -mt-2 px-3 py-2 rounded-t-lg border-b border-slate/20 bg-slate/10 mb-2">
        <p className="text-ink font-medium text-xs">{label}</p>
        <p className="mt-0.5 text-xs text-slate">{reason}</p>
      </div>
      <div className="mt-3 -mx-3 -mb-2 px-3 py-2 rounded-b-lg border-t border-slate/20 bg-slate/10 flex justify-end gap-1">
        <Button variant="ghost" size="sm" className="!px-2 !py-1 !text-xs" onClick={handleReject} disabled={isExecuting}>
          Reject
        </Button>
        <Button variant="primary" size="sm" className="!px-2 !py-1 !text-xs" onClick={handleApprove} loading={isExecuting} disabled={isExecuting}>
          Approve
        </Button>
      </div>
      {error && <p className="mt-1.5 text-[11px] text-apricot">{error}</p>}
    </div>
  );
}
