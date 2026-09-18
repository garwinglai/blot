"use client";

import { useEffect, useRef, useState } from "react";
import { useSeedOnOpen } from "@/hooks/ui/useSeedOnOpen";
import PlanFieldModal from "@/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/PlanContext/PlanFieldModal";

/**
 * Per-ad-set daily budget. Only shown when the campaign uses ad-set budgets
 * (ABO) — with a campaign budget (CBO) Meta splits automatically, so the card
 * keeps this read-only. Single-axis: just the daily $ for THIS ad set. Meta's
 * floor is ~$1/day, so we require at least that.
 */
export default function AdSetBudgetEditor({ isOpen, onClose, dailyCents, onSave }) {
  const initial = dailyCents > 0 ? Math.round(dailyCents / 100).toString() : "";
  const [draft, setDraft] = useSeedOnOpen(isOpen, initial);

  const n = Number(draft);
  const isValid = Number.isFinite(n) && n >= 1;
  const nextCents = isValid ? Math.round(n * 100) : null;
  const changed = nextCents !== dailyCents;

  return (
    <PlanFieldModal
      isOpen={isOpen}
      onClose={onClose}
      title="Ad set budget"
      description="How much Meta spends per day on this ad set. Each ad set carries its own budget in this campaign."
      onSave={() => onSave(nextCents)}
      canSave={isValid && changed}
    >
      <label className="block">
        <span className="block text-[12px] text-slate mb-1.5">Daily budget</span>
        <div className="flex items-center border border-slate/25 rounded-md bg-paper focus-within:border-plum focus-within:ring-1 focus-within:ring-plum/30 px-3 py-2">
          <span className="text-[14px] text-slate mr-1">$</span>
          <input
            type="number"
            inputMode="numeric"
            value={draft}
            onChange={(e) => setDraft(e.target.value.replace(/[^0-9]/g, ""))}
            placeholder="20"
            autoFocus
            className="flex-1 min-w-0 text-[14px] text-ink bg-transparent outline-none tabular-nums"
          />
          <span className="text-[12px] text-slate ml-1">per day</span>
        </div>
      </label>
    </PlanFieldModal>
  );
}
