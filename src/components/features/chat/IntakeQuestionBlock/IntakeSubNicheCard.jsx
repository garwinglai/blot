"use client";

import { useCallback, useEffect } from "react";
import { ExclamationTriangleIcon } from "@heroicons/react/24/outline";
import { getIndustryByLabel } from "@/playbooks/industriesMeta";
import IntakeFooter from "./IntakeFooter";

/**
 * Sub-niche intake — conditional step shown only for the 3 industries where
 * Meta's special_ad_categories declaration depends on what the specific
 * campaign promotes, not just the business's industry:
 *
 *   • Finance & Insurance — CREDIT only fires for credit/loan products
 *   • Legal Services — CREDIT only fires for debt relief
 *   • Mobile Apps & Games — ONLINE_GAMBLING_AND_GAMING only for real-money
 *
 * Every other industry skips this step entirely (handled at the step-list
 * level in IntakeQuestionBlock).
 *
 * Answer stored on plan_data.sub_niche. Read back by resolveSpecialAdCategories
 * at campaign push time, and surfaced for review in PlanBriefView's
 * MetaComplianceSection.
 */
export default function IntakeSubNicheCard({
  industryLabel,
  previousData,
  onSelect,
  onChatAbout,
  onPrev,
  disabled,
}) {
  const industry = getIndustryByLabel(industryLabel);
  const subNiche = industry?.subNiche || null;

  // Keyboard nav parity with other cards
  const handleKeyDown = useCallback(
    (e) => {
      if (disabled) return;
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "ArrowLeft") { e.preventDefault(); onPrev?.(); }
    },
    [disabled, onPrev]
  );
  useEffect(() => {
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleKeyDown]);

  // If industry somehow lost its sub-niche definition mid-intake, skip
  // gracefully — render a passthrough continue button.
  if (!subNiche) {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-[13px] text-ink/60">No compliance follow-up needed for {industryLabel}.</p>
        <IntakeFooter
          onBack={onPrev}
          onContinue={() => onSelect({ id: null, label: "No sub-niche" })}
          disabled={disabled}
        />
      </div>
    );
  }

  const selectedId = previousData?.id || null;
  const selectedOption = subNiche.options.find((o) => o.id === selectedId);

  const handlePick = (option) => {
    onSelect({
      id: option.id,
      label: option.label,
      triggers: option.triggers || [],
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="text-[13px] text-ink/70 leading-snug">{subNiche.question}</p>

      <div className="flex flex-col gap-2">
        {subNiche.options.map((option) => {
          const isSelected = selectedId === option.id;
          const triggersCategory = (option.triggers || []).length > 0;
          return (
            <button
              key={option.id}
              type="button"
              onClick={() => handlePick(option)}
              disabled={disabled}
              className={`flex items-start gap-2 rounded-lg border px-3 py-2.5 text-left transition-colors ${
                isSelected
                  ? "border-plum/40 bg-plum/5"
                  : "border-slate/20 bg-paper hover:border-slate/40"
              } ${disabled ? "opacity-50 cursor-not-allowed" : ""}`}
            >
              <div className={`mt-0.5 w-3.5 h-3.5 shrink-0 rounded-full border-2 transition-colors ${
                isSelected ? "border-plum bg-plum" : "border-slate/40 bg-paper"
              }`} />
              <div className="flex-1 min-w-0">
                <div className="text-[13px] text-ink leading-snug">{option.label}</div>
                {triggersCategory && (
                  <div className="mt-1 inline-flex items-start gap-1 text-[11px] text-amber-700">
                    <ExclamationTriangleIcon className="w-3 h-3 mt-0.5 shrink-0" />
                    <span>Triggers Meta&apos;s {option.triggers.join(", ").replace(/_/g, " ")} category — targeting will be restricted.</span>
                  </div>
                )}
              </div>
            </button>
          );
        })}
      </div>

      <p className="text-[11px] text-ink/45 leading-snug">
        Blot auto-declares the right Meta ad category based on your answer. Getting this
        right at intake is faster than getting flagged after launch.
      </p>

      <IntakeFooter
        onBack={onPrev}
        onChatAbout={onChatAbout}
        onContinue={selectedOption ? () => handlePick(selectedOption) : undefined}
        continueDisabled={!selectedOption}
        disabled={disabled}
      />
    </div>
  );
}
