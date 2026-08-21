"use client";

import { useEffect, useState } from "react";
import PlanFieldModal from "../PlanFieldModal";
import RadioCard from "./RadioCard";

// Budget-control editor — CBO (one campaign budget Meta allocates) vs ABO
// (fixed budget per ad set). Manual override of Blot's call (HITL). With a
// single ad set the two behave identically, so we warn rather than block —
// the user still decides.
const LEVELS = [
  {
    key: "campaign",
    title: "Campaign budget (CBO)",
    desc: "One budget for the campaign. Meta shifts spend to whichever ad set performs best. Best default.",
  },
  {
    key: "adset",
    title: "Ad set budgets (ABO)",
    desc: "A fixed budget per ad set. Use when a split must hold — e.g. guaranteeing spend on a retention audience.",
  },
];

export function budgetLevelLabel(level) {
  if (level === "adset") return "Ad set budgets (ABO)";
  return "Campaign budget (CBO)";
}

export default function BudgetLevelEditor({ isOpen, onClose, currentLevel, adSetCount, onSave }) {
  const [level, setLevel] = useState(currentLevel || "campaign");

  useEffect(() => {
    if (isOpen) setLevel(currentLevel || "campaign");
      // Seeded on the OPEN transition only. Reacting to the value as well would
    // re-seed mid-edit when the previous save's revalidation lands, throwing
    // the owner's pick away — see hooks/ui/useSeedOnOpen.
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  const singleAdSet = (Number(adSetCount) || 0) <= 1;

  return (
    <PlanFieldModal
      isOpen={isOpen}
      onClose={onClose}
      title="Budget control"
      description="Where the budget lives. Campaign-level lets Meta move spend to the best ad set; ad-set-level holds a fixed split."
      onSave={() => onSave(level)}
      canSave={!!level && level !== currentLevel}
    >
      {LEVELS.map((l) => (
        <RadioCard
          key={l.key}
          selected={level === l.key}
          onSelect={() => setLevel(l.key)}
          title={l.title}
          description={l.desc}
        />
      ))}
      {singleAdSet && level === "adset" && (
        <p className="text-[12px] text-apricot bg-apricot/10 border border-apricot/30 rounded-md px-3 py-2">
          With one ad set, ABO and CBO behave the same — a split only matters across multiple ad sets.
        </p>
      )}
      {/* Cross-level effect: where the budget lives changes whether the ad-set
          Budget row is editable. Flag the ripple at the moment of change. */}
      {level !== currentLevel && level === "adset" && (
        <p className="text-[12px] text-slate bg-plum/5 border border-plum/20 rounded-md px-3 py-2">
          Each ad set gets its own daily budget, editable on the Ad sets step.
        </p>
      )}
      {level !== currentLevel && level === "campaign" && (
        <p className="text-[12px] text-slate bg-plum/5 border border-plum/20 rounded-md px-3 py-2">
          Meta controls one budget and shifts it to the best ad set. Ad-set budgets become read-only.
        </p>
      )}
    </PlanFieldModal>
  );
}
