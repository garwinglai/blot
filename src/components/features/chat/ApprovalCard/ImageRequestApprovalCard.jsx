"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { useExecuteBlotAction } from "@/hooks";
import { getTemplateById, getTemplatesByAspect } from "@/lib/layout/resolveTemplate";
import LayoutWireframe from "@/components/features/chat/ChatInput/mentions/LayoutWireframe";

const DIMENSION_LABELS = {
  "1:1": "Square",
  "4:5": "Portrait",
  "9:16": "Story",
  "16:9": "Landscape",
};

const OBJECTIVE_LABELS = {
  awareness: "Awareness",
  traffic: "Traffic",
  leads: "Leads",
  conversions: "Conversions",
  buyers: "Conversions",
};

const PLACEHOLDER_COPY = ["your headline", "your subhead", "learn more"];

function DetailsList({ ir }) {
  const copy = ir.copy || {};
  const hasRealCopy = (v) =>
    v && typeof v === "string" && !PLACEHOLDER_COPY.includes(v.toLowerCase().trim());

  const rows = [
    ["prompt", ir.prompt || ir.hook || "—"],
    ["objective", OBJECTIVE_LABELS[ir.objective] || ir.objective || "—"],
    ["dimensions", DIMENSION_LABELS[ir.dimensions] || ir.dimensions],
    ["layout", ir.layout_id === "auto_layout" ? "Auto" : (ir.layout_id || "—")],
    ...(hasRealCopy(copy.headline) ? [["headline", copy.headline]] : []),
    ...(hasRealCopy(copy.subhead) ? [["subhead", copy.subhead]] : []),
    ...(hasRealCopy(copy.cta) ? [["cta", copy.cta]] : []),
    ...(ir.assets?.length ? [["images", `${ir.assets.length}`]] : []),
    ...(ir.edits?.length ? [["edits", ir.edits.map((e) => e.type).join(", ")]] : []),
  ];

  return (
    <div className="space-y-1 max-h-48 overflow-y-auto">
      {rows.map(([key, value]) => (
        <div key={key} className="text-xs leading-tight">
          <span className="font-bold text-ink">{key}:</span>{" "}
          <span className="text-ink/80 whitespace-pre-wrap break-words">{String(value)}</span>
        </div>
      ))}
    </div>
  );
}

function AssetImage({ url, role, className = "" }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <div
        className={`rounded-lg bg-slate/10 flex items-center justify-center border border-silver/20 ${className}`}
      >
        <span className="text-[10px] text-slate">{role || "Image"}</span>
      </div>
    );
  }
  return (
    <div className={`rounded-lg overflow-hidden border border-silver/20 ${className}`}>
      <img src={url} alt="" className="w-full h-full object-cover" onError={() => setFailed(true)} />
    </div>
  );
}

/**
 * Approval card for ImageRequest (HITL flow).
 * Presents the proposed creative in a clean, marketing-friendly layout.
 */
const REJECT_REQUEST_URL = "/api/images/reject-request";

export default function ImageRequestApprovalCard({ pendingAction, onSuccess, onReject, conversationId }) {
  const { execute, isExecuting, error, data } = useExecuteBlotAction(conversationId);
  const [rejected, setRejected] = useState(false);
  const [rejectError, setRejectError] = useState(null);
  const [isRejecting, setIsRejecting] = useState(false);

  if (!pendingAction?.action || !pendingAction?.payload?.image_request) return null;
  if (rejected) return null;

  const ir = pendingAction.payload.image_request;
  const reason = pendingAction.reason || "Review your creative";

  const handleApprove = async () => {
    const result = await execute(pendingAction);
    if (result) onSuccess?.(result);
  };

  const handleReject = async () => {
    setRejectError(null);
    setIsRejecting(true);
    try {
      const res = await fetch(REJECT_REQUEST_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversation_id: conversationId,
          image_request: ir,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setRejectError(json.error || "Failed to save draft");
        return;
      }
      setRejected(true);
      onReject?.();
    } catch (err) {
      setRejectError(err.message || "Failed to save draft");
    } finally {
      setIsRejecting(false);
    }
  };

  if (data) {
    return (
      <div className="mt-3 rounded-xl border border-grape/30 bg-grape/5 px-4 py-3 text-sm text-ink">
        {data.message || "Done."}
      </div>
    );
  }

  const isGenericReason = !reason || /user approved|proposal recorded/i.test(reason);
  const headerLabel = isGenericReason ? "Your creative" : reason;

  // Layout: show actual template, or first matching for aspect when auto
  const layoutTemplate =
    ir.layout_id && ir.layout_id !== "auto_layout"
      ? getTemplateById(ir.layout_id)
      : getTemplatesByAspect(ir.dimensions)?.[0] ?? null;

  const primaryAsset = ir.assets?.[0];
  const hasImage = primaryAsset?.url;

  return (
    <div className="mt-3 rounded-xl border border-silver/40 bg-paper shadow-sm overflow-hidden">
      <div className="px-4 py-2 border-b border-silver/20">
        <p className="text-xs font-medium text-slate uppercase tracking-wider">{headerLabel}</p>
      </div>

      <div className="px-4 py-3">
        <div className="grid gap-3 grid-cols-[minmax(0,1fr)_minmax(120px,1.2fr)]">
          {/* Col 1: All schema data */}
          <div className="min-w-0">
            <p className="text-[10px] font-semibold text-slate uppercase tracking-wider mb-1">Details</p>
            <DetailsList ir={ir} />
          </div>

          {/* Col 2: Image and wireframe side by side, same size */}
          <div className="min-w-0 flex gap-2 items-start">
            {hasImage && (
              <AssetImage
                url={primaryAsset.url}
                role={primaryAsset.role}
                className="w-20 h-20 flex-shrink-0"
              />
            )}
            <div className="flex-shrink-0 flex flex-col">
              <p className="text-[10px] font-semibold text-slate uppercase tracking-wider mb-1">Layout</p>
              {layoutTemplate ? (
                <>
                  <LayoutWireframe
                    slots={layoutTemplate.slots}
                    aspectRatio={layoutTemplate.aspectRatio}
                    className="rounded border border-slate/30 w-20 h-20 flex-shrink-0"
                  />
                  <p className="text-xs text-ink mt-1 truncate max-w-20">
                    {ir.layout_id === "auto_layout" ? `Auto — ${layoutTemplate.name}` : layoutTemplate.name}
                  </p>
                </>
              ) : (
                <div className="w-20 h-20 flex-shrink-0 rounded border border-slate/30 bg-slate/10 flex items-center justify-center">
                  <span className="text-[10px] font-medium text-slate">—</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="px-4 py-2.5 bg-slate/5 border-t border-silver/20 flex gap-2 justify-end">
        <Button variant="ghost" size="sm" onClick={handleReject} disabled={isExecuting || isRejecting}>
          Reject
        </Button>
        <Button variant="primary" size="sm" onClick={handleApprove} loading={isExecuting} disabled={isExecuting || isRejecting}>
          Approve
        </Button>
      </div>
      {(error || rejectError) && (
        <p className="px-4 pb-2 text-xs text-apricot">{error || rejectError}</p>
      )}
    </div>
  );
}
