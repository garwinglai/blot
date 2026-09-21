"use client";

import { useEffect, useRef, useState } from "react";
import { useSeedOnOpen } from "@/hooks/ui/useSeedOnOpen";
import PlanFieldModal from "@/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/PlanContext/PlanFieldModal";
import { revalidateAfterAction } from "@/components/features/chat/CampaignActionApprovalCard/revalidateAfterAction";

const money = (cents) => `$${(cents / 100).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;

/**
 * Change a LIVE budget, in the same modal shell every plan field editor uses
 * (AdSetBudgetsEditor is the draft-page twin of this).
 *
 * ⚠️ THE DIFFERENCE FROM THE DRAFT TWIN IS THAT THIS ONE SPENDS MONEY ON SAVE. The draft
 * editor writes to plan_data and nothing happens until push; this writes to Meta
 * immediately. Identical chrome would otherwise invite identical carelessness, so the
 * modal states the change from → to and what it costs before the owner commits — and the
 * save goes through /api/campaign-actions/execute, the SAME executor Blot's approval cards
 * use, so ownership checks, the Meta write, the plan_data mirror and the decision_log entry
 * all stay in one place rather than growing a second implementation.
 *
 * ⚠️ THE 20% LINE IS NAMED, NEVER ENFORCED. A jump over ~20% restarts the ad set's learning
 * phase, which is a real cost and sometimes exactly the intent. Per feedback_no_hard_blocks
 * it is stated and the owner decides.
 */
export default function SetupBudgetModal({ isOpen, onClose, entityType, entityId, currentCents, isDaily, onSaved }) {
  const initial = currentCents > 0 ? Math.round(currentCents / 100).toString() : "";
  const [draft, setDraft] = useSeedOnOpen(isOpen, initial);

  const n = Number(draft);
  const isValid = Number.isFinite(n) && n >= 1;
  const nextCents = isValid ? Math.round(n * 100) : null;
  const changed = nextCents !== currentCents;
  const pct = currentCents && nextCents ? Math.round(((nextCents - currentCents) / currentCents) * 100) : 0;
  const period = isDaily ? "per day" : "total";

  async function save() {
    const res = await fetch("/api/campaign-actions/execute", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action_type: "scale",
        entity_type: entityType,
        entity_id: entityId,
        params: { new_budget_cents: nextCents, current_budget_cents: currentCents },
      }),
    });
    const data = await res.json();
    // PlanFieldModal surfaces a thrown message and holds the modal open on failure.
    if (!res.ok || data.success === false) throw new Error(data.error || "Meta rejected the change.");
    // The same revalidation Blot's approval cards run, so a budget changed HERE and a budget
    // changed in CHAT leave the app in the same state — including the campaigns list, which
    // shows the number and which this pane has no other reason to know about.
    revalidateAfterAction({ campaignId: data?.campaign_id, entityId });
    onSaved?.();
  }

  return (
    <PlanFieldModal
      isOpen={isOpen}
      onClose={onClose}
      title={entityType === "campaign" ? "Campaign budget" : "Ad set budget"}
      description={
        entityType === "campaign"
          ? "How much Meta spends per day across this campaign. Meta splits it between your ad sets."
          : "How much Meta spends per day on this ad set."
      }
      onSave={save}
      canSave={isValid && changed}
      saveLabel="Save to Meta"
    >
      <label className="block">
        <span className="block text-[12px] text-slate mb-1.5">{isDaily ? "Daily budget" : "Lifetime budget"}</span>
        <div className="flex items-center border border-slate/25 rounded-md bg-paper focus-within:border-plum focus-within:ring-1 focus-within:ring-plum/30 px-3 py-2">
          <span className="text-[14px] text-slate mr-1">$</span>
          <input
            type="number"
            inputMode="numeric"
            value={draft}
            onChange={(e) => setDraft(e.target.value.replace(/[^0-9]/g, ""))}
            autoFocus
            className="flex-1 min-w-0 text-[14px] text-ink bg-transparent outline-none tabular-nums"
          />
          <span className="text-[12px] text-slate ml-1">{period}</span>
        </div>
      </label>

      {changed && isValid && (
        <div className="rounded-md bg-slate/5 px-3 py-2.5">
          <p className="text-[13px] text-ink">
            <span className="text-ink/55 line-through">{money(currentCents)} {period}</span>
            <span className="mx-1.5 text-slate">to</span>
            <span className="font-medium">{money(nextCents)} {period}</span>
            <span className="ml-1.5 text-slate tabular-nums">({pct > 0 ? "+" : ""}{pct}%)</span>
          </p>
          <p className="mt-1.5 text-[12px] leading-relaxed text-slate">
            {Math.abs(pct) > 20
              ? "Anything over about 20% restarts Meta's learning phase, so delivery is rougher for a few days while it re-optimises. Smaller steps every couple of days avoid that."
              : "Small enough to keep Meta's learning intact."}
          </p>
          <p className="mt-1.5 text-[12px] leading-relaxed text-slate">This changes your live campaign on Meta right away.</p>
        </div>
      )}
    </PlanFieldModal>
  );
}
