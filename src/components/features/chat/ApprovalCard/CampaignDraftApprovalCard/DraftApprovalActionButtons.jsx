"use client";

import { Button } from "@/components/ui/Button";

export default function DraftApprovalActionButtons({ error, onReject, onContinue, showContinue, disabled }) {
  return (
    <div className="flex items-center gap-3 shrink-0">
      {error && <p className="text-sm text-apricot truncate max-w-[140px]">{error}</p>}
      <Button variant="ghost" size="sm" onClick={onReject} disabled={disabled}>
        Reject
      </Button>
      {showContinue && (
        <Button variant="primary" size="sm" onClick={onContinue} disabled={disabled}>
          Continue to Ads
        </Button>
      )}
    </div>
  );
}
