"use client";

import { useEffect, useState } from "react";
import PlanFieldModal from "../PlanFieldModal";

/**
 * Optional campaign spend cap — a lifetime ceiling on total spend for the whole
 * campaign, independent of the daily/lifetime budget. Empty = no cap (Meta only
 * limits by budget). Stored in cents on plan_data.spend_cap_cents; push sends it
 * to the campaign in cents. Meta requires the cap to sit above the budget, so we
 * only enforce a $1 floor here and let Meta surface a too-low cap at push.
 */
export default function SpendCapEditor({ isOpen, onClose, capCents, onSave }) {
  const initial = capCents > 0 ? Math.round(capCents / 100).toString() : "";
  const [draft, setDraft] = useState(initial);
  useEffect(() => { if (isOpen) setDraft(initial); }, [isOpen, initial]);

  const trimmed = draft.trim();
  const n = Number(trimmed);
  const cleared = trimmed === "";
  const isValid = cleared || (Number.isFinite(n) && n >= 1);
  const nextCents = cleared ? null : Math.round(n * 100);
  const changed = nextCents !== (capCents > 0 ? capCents : null);

  return (
    <PlanFieldModal
      isOpen={isOpen}
      onClose={onClose}
      title="Spend cap"
      description="The most this campaign will ever spend in total, across its whole run. Leave blank for no cap, and Meta limits spend by your budget alone."
      onSave={() => onSave(nextCents)}
      canSave={isValid && changed}
    >
      <label className="block">
        <span className="block text-[12px] text-slate mb-1.5">Total cap (optional)</span>
        <div className="flex items-center border border-slate/25 rounded-md bg-paper focus-within:border-plum focus-within:ring-1 focus-within:ring-plum/30 px-3 py-2">
          <span className="text-[14px] text-slate mr-1">$</span>
          <input
            type="number"
            inputMode="numeric"
            value={draft}
            onChange={(e) => setDraft(e.target.value.replace(/[^0-9]/g, ""))}
            placeholder="No cap"
            autoFocus
            className="flex-1 min-w-0 text-[14px] text-ink bg-transparent outline-none tabular-nums"
          />
          <span className="text-[12px] text-slate ml-1">total</span>
        </div>
      </label>
    </PlanFieldModal>
  );
}

export function formatSpendCap(capCents) {
  if (!capCents || capCents <= 0) return "No cap";
  return `$${Math.round(capCents / 100).toLocaleString()} total`;
}
