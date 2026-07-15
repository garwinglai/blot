"use client";

import { useEffect, useState } from "react";
import PlanFieldModal from "../PlanFieldModal";
import RadioCard from "./RadioCard";

// The two cap strategies both carry a dollar amount, with different meanings.
const CAP_META = {
  COST_CAP: { label: "Cost cap (max average per result)", placeholder: "30" },
  LOWEST_COST_WITH_BID_CAP: { label: "Bid cap (max per auction bid)", placeholder: "10" },
};
const isCap = (s) => s === "COST_CAP" || s === "LOWEST_COST_WITH_BID_CAP";

// Bid-strategy editor. Automatic (lowest cost) is the default — Meta spends the
// budget for the most results. A cost cap holds an average cost per result; a
// bid cap limits each auction bid. Both trade some volume for control.
export default function BidStrategyEditor({ isOpen, onClose, currentStrategy, currentCapCents, onSave }) {
  const [strategy, setStrategy] = useState(currentStrategy || "LOWEST_COST_WITHOUT_CAP");
  const [cap, setCap] = useState(currentCapCents != null ? String(Math.round(currentCapCents / 100)) : "");

  useEffect(() => {
    if (isOpen) {
      setStrategy(currentStrategy || "LOWEST_COST_WITHOUT_CAP");
      setCap(currentCapCents != null ? String(Math.round(currentCapCents / 100)) : "");
    }
  }, [isOpen, currentStrategy, currentCapCents]);

  const capCents = Number(cap) > 0 ? Math.round(Number(cap) * 100) : null;
  const capStrategy = isCap(strategy);
  const isValid = !capStrategy || capCents > 0;
  const changed = strategy !== (currentStrategy || "LOWEST_COST_WITHOUT_CAP") || (capStrategy && capCents !== currentCapCents);

  return (
    <PlanFieldModal
      isOpen={isOpen}
      onClose={onClose}
      title="Bid strategy"
      description="How Meta bids in the auction. Automatic maximizes results for the budget; a cost cap holds your average cost per result; a bid cap limits each auction bid."
      onSave={() => onSave(strategy, capCents)}
      canSave={isValid && changed}
    >
      <RadioCard
        selected={strategy === "LOWEST_COST_WITHOUT_CAP"}
        onSelect={() => setStrategy("LOWEST_COST_WITHOUT_CAP")}
        title="Automatic (lowest cost)"
        description="Meta spends the full budget for the most results it can get. Best default for testing."
      />
      <RadioCard
        selected={strategy === "COST_CAP"}
        onSelect={() => setStrategy("COST_CAP")}
        title="Cost cap"
        description="Hold an average cost per result. Protects economics but can under-deliver if the cap is too tight."
      />
      <RadioCard
        selected={strategy === "LOWEST_COST_WITH_BID_CAP"}
        onSelect={() => setStrategy("LOWEST_COST_WITH_BID_CAP")}
        title="Bid cap"
        description="Cap the most Meta bids in any single auction. The most manual control, and the easiest to under-deliver with. For experienced buyers."
      />
      {capStrategy && (
        <label className="block">
          <span className="block text-[12px] text-slate mb-1.5">{CAP_META[strategy].label}</span>
          <div className="flex items-center border border-slate/25 rounded-md bg-paper focus-within:border-plum focus-within:ring-1 focus-within:ring-plum/30 px-3 py-2">
            <span className="text-[14px] text-slate mr-1">$</span>
            <input
              type="number"
              inputMode="numeric"
              value={cap}
              onChange={(e) => setCap(e.target.value.replace(/[^0-9]/g, ""))}
              placeholder={CAP_META[strategy].placeholder}
              className="flex-1 min-w-0 text-[14px] text-ink bg-transparent outline-none tabular-nums"
            />
          </div>
        </label>
      )}
    </PlanFieldModal>
  );
}

export function formatBidStrategy(strategy, capCents) {
  if (strategy === "COST_CAP") return capCents != null ? `Cost cap $${Math.round(capCents / 100)}` : "Cost cap";
  if (strategy === "LOWEST_COST_WITH_BID_CAP") return capCents != null ? `Bid cap $${Math.round(capCents / 100)}` : "Bid cap";
  return "Automatic (lowest cost)";
}
