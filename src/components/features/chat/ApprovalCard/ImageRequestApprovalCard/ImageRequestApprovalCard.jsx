"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { useExecuteBlotAction } from "@/hooks";
import ImageRequestDetailsList from "./ImageRequestDetailsList";

const REJECT_REQUEST_URL = "/api/images/reject-request";

export default function ImageRequestApprovalCard({ pendingAction, onSuccess, onReject, conversationId }) {
  const { execute, isExecuting, error, data } = useExecuteBlotAction(conversationId);
  const [promptExpanded, setPromptExpanded] = useState(false);
  const [selectedDimensions, setSelectedDimensions] = useState(null);
  const [selectedLayoutId, setSelectedLayoutId] = useState(null);
  const [editedCopy, setEditedCopy] = useState(null);

  const ir = pendingAction?.payload?.image_request;
  if (!ir || typeof ir !== "object") return null;

  const baseCopy = ir.copy && typeof ir.copy === "object" ? ir.copy : {};
  const effectiveCopy = editedCopy ? { ...baseCopy, ...editedCopy } : baseCopy;

  const mergedImageRequest = {
    ...ir,
    copy: effectiveCopy,
    dimensions: selectedDimensions ?? ir.dimensions ?? "1:1",
    layout_id: selectedLayoutId ?? ir.layout_id ?? "auto_layout",
  };

  const handleCopyChange = (field, value) => {
    setEditedCopy((prev) => ({ ...(prev ?? {}), [field]: value }));
  };

  const handleApprove = async () => {
    const result = await execute({
      ...pendingAction,
      payload: { ...pendingAction.payload, image_request: mergedImageRequest },
    });
    if (result) onSuccess?.(result);
  };

  const handleReject = async () => {
    try {
      const res = await fetch(REJECT_REQUEST_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversation_id: conversationId,
          image_request: mergedImageRequest,
        }),
      });
      if (!res.ok) throw new Error("Failed to save draft");
    } catch (err) {
      console.error("[ImageRequestApprovalCard] Reject failed:", err);
    }
    onReject?.();
  };

  if (data) {
    return (
      <div className="mt-2 rounded-lg border border-grape/40 bg-grape/10 px-3 py-2 text-xs text-ink">
        <span>Request approved. Generation in progress.</span>
      </div>
    );
  }

  return (
    <div className="mt-3 rounded-xl border border-ink/15 bg-paper p-4 shadow-sm overflow-hidden">
      <div className="-mx-4 -mt-4 px-4 py-3 rounded-t-xl border-b border-slate/20 bg-slate/10 mb-3">
        <p className="text-xs text-slate">{pendingAction.reason || "Review and approve to continue."}</p>
      </div>
      <ImageRequestDetailsList
        ir={mergedImageRequest}
        promptExpanded={promptExpanded}
        onPromptToggle={() => setPromptExpanded((e) => !e)}
        selectedDimensions={selectedDimensions}
        onDimensionsChange={setSelectedDimensions}
        selectedLayoutId={selectedLayoutId}
        onLayoutChange={setSelectedLayoutId}
        copy={effectiveCopy}
        onCopyChange={handleCopyChange}
      />
      <div className="mt-4 -mx-4 -mb-4 px-4 py-3 rounded-b-xl border-t border-slate/20 bg-slate/10">
        {error && <p className="mb-2 text-[11px] text-apricot">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={handleReject} disabled={isExecuting}>
            Ask for changes
          </Button>
          <Button variant="primary" size="sm" onClick={handleApprove} loading={isExecuting} disabled={isExecuting}>
            Approve
          </Button>
        </div>
      </div>
    </div>
  );
}
