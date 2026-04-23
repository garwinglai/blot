"use client";

import { useState, useEffect } from "react";
import { ChevronRightIcon } from "@heroicons/react/24/outline";
import IntakeFooter from "./IntakeFooter";

/**
 * Step 1: Meta objective selection — Rams-style uniform list.
 * Aligned columns: radio · label · short description · "Blot recommends" accent.
 * Full explanations live behind a single "Learn about objectives" expander so
 * per-row tooltips don't clutter the default view.
 */
const OBJECTIVES = [
  {
    id: "OUTCOME_SALES",
    label: "Sales",
    short: "Purchases",
    detail: "Drive purchases on your site or app. Best for e-commerce — Meta optimizes for people most likely to buy. Requires a Meta pixel with purchase events.",
  },
  {
    id: "OUTCOME_LEADS",
    label: "Leads",
    short: "Forms, calls, sign-ups",
    detail: "Best for service businesses, B2B, or high-consideration products. Meta finds people likely to submit a form or leave their info.",
  },
  {
    id: "OUTCOME_TRAFFIC",
    label: "Traffic",
    short: "Site clicks",
    detail: "Good early on when you don't have conversion data yet. Meta optimizes for link clicks — not purchases, so CPA isn't guaranteed.",
  },
  {
    id: "OUTCOME_ENGAGEMENT",
    label: "Engagement",
    short: "Likes, shares, follows",
    detail: "Use when engagement itself is the outcome: social proof on posts, page growth, messages. Not a conversion goal.",
  },
  {
    id: "OUTCOME_AWARENESS",
    label: "Awareness",
    short: "Brand reach",
    detail: "For brand campaigns with meaningful budget. Meta optimizes for impressions and reach, not clicks or conversions.",
  },
  {
    id: "OUTCOME_APP_PROMOTION",
    label: "App Promotion",
    short: "App installs",
    detail: "For mobile apps only. Meta optimizes for installs, or specific in-app events if tracked via the Facebook SDK.",
  },
];

export default function IntakeObjectiveCard({
  recommendedObjective,
  previousData,
  onSelect,
  onChatAbout,
  onPrev,
  disabled,
}) {
  const [selectedId, setSelectedId] = useState(
    previousData?.id || recommendedObjective || "OUTCOME_SALES"
  );
  const [learnOpen, setLearnOpen] = useState(false);

  useEffect(() => {
    if (previousData?.id) setSelectedId(previousData.id);
  }, [previousData?.id]);

  // If the user hasn't picked yet, keep the radio aligned with the live
  // recommendation — otherwise a mid-step industry change in BrandKitPanel
  // would move the "Blot recommends" accent while leaving the radio on the
  // stale row.
  useEffect(() => {
    if (previousData?.id) return;
    if (recommendedObjective) setSelectedId(recommendedObjective);
  }, [recommendedObjective, previousData?.id]);

  const handleContinue = () => {
    const chosen = OBJECTIVES.find((o) => o.id === selectedId);
    if (!chosen) return;
    onSelect?.({
      id: chosen.id,
      label: chosen.label,
      description: chosen.short,
    });
  };

  return (
    <div className="space-y-3">
      <div className="space-y-0.5">
        {OBJECTIVES.map((obj) => (
          <ObjectiveRow
            key={obj.id}
            objective={obj}
            isSelected={obj.id === selectedId}
            isRecommended={obj.id === recommendedObjective}
            onSelect={() => setSelectedId(obj.id)}
            disabled={disabled}
          />
        ))}
      </div>

      <button
        type="button"
        onClick={() => setLearnOpen((v) => !v)}
        className="inline-flex items-center gap-1 text-[12px] text-slate/60 hover:text-ink/70 transition-colors"
      >
        <ChevronRightIcon className={`w-3 h-3 transition-transform ${learnOpen ? "rotate-90" : ""}`} />
        {learnOpen ? "Hide objective details" : "Learn about objectives"}
      </button>

      {learnOpen && (
        <div className="rounded-lg border border-slate/15 bg-slate/[0.02] p-3 space-y-2.5">
          {OBJECTIVES.map((obj) => (
            <div key={obj.id} className="space-y-0.5">
              <p className="text-[12px] font-medium text-ink">{obj.label}</p>
              <p className="text-[11px] text-ink/60 leading-snug">{obj.detail}</p>
            </div>
          ))}
        </div>
      )}

      <IntakeFooter
        onBack={onPrev}
        onChatAbout={onChatAbout}
        onContinue={handleContinue}
        continueLabel="Continue"
        continueDisabled={!selectedId}
        disabled={disabled}
      />
    </div>
  );
}

function ObjectiveRow({ objective, isSelected, isRecommended, onSelect, disabled }) {
  return (
    <button
      type="button"
      onClick={onSelect}
      disabled={disabled}
      className={`w-full flex items-center gap-3 px-2.5 py-2 rounded-md text-left transition-colors
        ${isSelected ? "bg-ink/5" : "hover:bg-slate/5"}
        ${disabled ? "cursor-not-allowed opacity-60" : ""}`}
    >
      {/* Radio */}
      <span
        className={`w-4 h-4 rounded-full border shrink-0 flex items-center justify-center transition-colors
          ${isSelected ? "border-ink" : "border-slate/30"}`}
      >
        {isSelected && <span className="w-2 h-2 rounded-full bg-ink" />}
      </span>

      {/* Label — fixed column */}
      <span className="text-[13px] font-medium text-ink w-28 shrink-0">{objective.label}</span>

      {/* Short description — fills remaining space */}
      <span className="text-[12px] text-ink/55 flex-1 truncate">{objective.short}</span>

      {/* Blot-recommends accent */}
      {isRecommended && (
        <span className="text-[11px] text-plum/75 font-medium shrink-0">Blot recommends</span>
      )}
    </button>
  );
}
