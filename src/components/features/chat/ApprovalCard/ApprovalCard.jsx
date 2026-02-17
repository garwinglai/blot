"use client";

import { useState } from "react";
import ReactMarkdown from "react-markdown";
import { Button } from "@/components/ui/Button";
import { useExecuteBlotAction } from "@/hooks";
import ImageRequestApprovalCard from "./ImageRequestApprovalCard";

function getActionLabel(action, payload) {
  switch (action) {
    case "create_campaign":
      return `Create campaign${payload?.name ? ` "${payload.name}"` : ""}`;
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

export default function ApprovalCard({ pendingAction, onSuccess, onReject, conversationId }) {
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
      <div className="mt-3 rounded-lg border border-grape/30 bg-grape/5 px-3 py-2 text-sm text-ink">
        {pendingAction.action === "approve_image_prompt" && data.display_markdown ? (
          <div className="[&_img]:max-h-64 [&_img]:rounded-lg [&_img]:my-2">
            <ReactMarkdown>{data.display_markdown}</ReactMarkdown>
          </div>
        ) : (
          "Done. Campaign action completed."
        )}
      </div>
    );
  }

  return (
    <div className="mt-3 rounded-lg border border-ink/20 bg-paper/50 px-3 py-2 text-sm text-ink">
      <p className="font-medium">{label}</p>
      <p className="mt-1 text-ink/80">{reason}</p>
      <div className="mt-2 flex gap-2">
        <Button variant="primary" size="sm" onClick={handleApprove} loading={isExecuting} disabled={isExecuting}>
          Approve
        </Button>
        <Button variant="ghost" size="sm" onClick={handleReject} disabled={isExecuting}>
          Reject
        </Button>
      </div>
      {error && <p className="mt-2 text-apricot">{error}</p>}
    </div>
  );
}
