"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { getLayoutDisplayName } from "@/lib/layout/resolveTemplate";

const SUBMIT_URL = "/api/campaign-drafts/submit";

export default function FinalReviewCard({ pendingAction, onSuccess, onReject }) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [data, setData] = useState(null);

  const payload = pendingAction?.payload || {};
  const draftId = payload.draft_id;
  const experimentId = payload.experiment_id;
  const draftSummary = payload.draft_summary;
  const creativeSummary = payload.creative_batch_summary;
  const imageLayout = payload.image_layout;

  const handleSubmit = async (mode) => {
    if (!draftId) {
      setError("Missing draft_id");
      return null;
    }
    setIsSubmitting(true);
    setError(null);
    try {
      const res = await fetch(SUBMIT_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          draft_id: draftId,
          experiment_id: experimentId,
          mode,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || "Submit failed");
        return null;
      }
      setData(json);
      onSuccess?.(json);
      return json;
    } catch (err) {
      setError(err.message || "Request failed");
      return null;
    } finally {
      setIsSubmitting(false);
    }
  };

  if (data) {
    return (
      <div className="mt-2 rounded-lg border border-grape/40 bg-grape/10 px-3 py-2 text-xs text-ink">
        {data.message || "Great, approved. Will be saved as draft."}
      </div>
    );
  }

  const reason = pendingAction?.reason;
  const layoutName = imageLayout?.layout_id ? getLayoutDisplayName(imageLayout.layout_id) : null;

  return (
    <div className="mt-2 rounded-lg border border-slate/20 bg-slate/5 overflow-hidden">
      <div className="px-3 py-2.5 space-y-2 text-xs">
        <p className="font-medium text-ink">Final review</p>
        {reason && <p className="text-slate/80">{reason}</p>}

        <div className="space-y-1.5">
          <p className="font-medium text-slate/90 text-[10px] uppercase tracking-wide">Campaign</p>
          {draftSummary?.campaign_name && (
            <p className="text-slate/80">{draftSummary.campaign_name} — {draftSummary.budget_display}</p>
          )}
          {draftSummary?.break_even_roas != null && draftSummary?.break_even_cpa != null && (
            <p className="text-[11px]">
              Break-even ROAS: {Number(draftSummary.break_even_roas).toFixed(2)} | Max CPA: $
              {(Number(draftSummary.break_even_cpa) / 100).toFixed(0)}
            </p>
          )}
        </div>

        <div className="space-y-1.5 pt-1 border-t border-slate/15">
          <p className="font-medium text-slate/90 text-[10px] uppercase tracking-wide">Creative</p>
          {creativeSummary?.angle_name && (
            <p className="text-slate/80">Angle: {creativeSummary.angle_name}</p>
          )}
          {creativeSummary?.hooks?.length > 0 && (
            <p className="text-[11px] text-slate/70">Hooks: {creativeSummary.hooks.slice(0, 2).join(", ")}</p>
          )}
          {creativeSummary?.headlines?.length > 0 && (
            <p className="text-[11px] text-slate/70">Headlines: {creativeSummary.headlines.slice(0, 2).join(", ")}</p>
          )}
        </div>

        {imageLayout && (
          <div className="space-y-1.5 pt-1 border-t border-slate/15">
            <p className="font-medium text-slate/90 text-[10px] uppercase tracking-wide">Layout</p>
            {layoutName && <p className="text-slate/80">{layoutName}</p>}
            {imageLayout.hook_on_image && (
              <p className="text-[11px] text-slate/70">Hook on image: {imageLayout.hook_on_image}</p>
            )}
            {imageLayout.headline_on_image && (
              <p className="text-[11px] text-slate/70">Headline on image: {imageLayout.headline_on_image}</p>
            )}
          </div>
        )}

        <div className="pt-2 border-t border-slate/15">
          <p className="font-medium text-slate/90 text-[11px] mb-1">What happens next</p>
          <p className="text-[11px] text-slate/70">Add images (coming soon) → Review in Meta → Publish</p>
        </div>
      </div>
      <div className="px-3 py-2 flex justify-end gap-1.5 border-t border-slate/15 bg-slate/5">
        <Button
          variant="ghost"
          size="sm"
          className="!px-2 !py-1 !text-xs"
          onClick={onReject}
          disabled={isSubmitting}
        >
          Reject
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="!px-2 !py-1 !text-xs"
          onClick={() => handleSubmit("live")}
          loading={isSubmitting}
          disabled={isSubmitting}
        >
          Continue to Images
        </Button>
        <Button
          variant="primary"
          size="sm"
          className="!px-2 !py-1 !text-xs"
          onClick={() => handleSubmit("draft")}
          loading={isSubmitting}
          disabled={isSubmitting}
        >
          Save as draft
        </Button>
      </div>
      {error && <p className="px-3 pb-2 text-[11px] text-apricot">{error}</p>}
    </div>
  );
}
