"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";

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
        {data.message || "Done."}
      </div>
    );
  }

  const reason = pendingAction?.reason;

  return (
    <div className="mt-2 rounded-lg border border-slate/20 bg-slate/5 overflow-hidden">
      <div className="px-3 py-2.5 space-y-2 text-xs">
        <p className="font-medium text-ink">Final review</p>
        {reason && (
          <p className="text-slate/80">{reason}</p>
        )}
        {draftSummary?.campaign_name && (
          <p className="text-slate/80">{draftSummary.campaign_name} — {draftSummary.budget_display}</p>
        )}
        {creativeSummary?.angle_name && (
          <p className="text-slate/70">Creative: {creativeSummary.angle_name}</p>
        )}
      </div>
      <div className="px-3 py-2 flex justify-end gap-1.5 border-t border-slate/15 bg-slate/5">
        <Button
          variant="ghost"
          size="sm"
          className="!px-2 !py-1 !text-xs"
          onClick={() => handleSubmit("draft")}
          loading={isSubmitting}
          disabled={isSubmitting}
        >
          Save as Draft
        </Button>
        <Button
          variant="primary"
          size="sm"
          className="!px-2 !py-1 !text-xs"
          onClick={() => handleSubmit("live")}
          loading={isSubmitting}
          disabled={isSubmitting}
        >
          Go Live
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="!px-2 !py-1 !text-xs"
          onClick={onReject}
          disabled={isSubmitting}
        >
          Cancel
        </Button>
      </div>
      {error && <p className="px-3 pb-2 text-[11px] text-apricot">{error}</p>}
    </div>
  );
}
