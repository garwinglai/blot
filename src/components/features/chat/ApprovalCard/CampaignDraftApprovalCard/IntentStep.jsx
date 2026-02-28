"use client";

import AdIntentChoice from "../../AdIntentChoice";
import { AWARENESS_LEVELS } from "@/playbooks/creativePlaybooks";
import { StepBreadcrumb } from "./StepBreadcrumb";

export default function IntentStep({ recommended, onSelect, onBack, disabled, objective, selectedAwarenessLevel }) {
  const awarenessLabel = selectedAwarenessLevel ? (AWARENESS_LEVELS[selectedAwarenessLevel]?.label ?? selectedAwarenessLevel) : null;

  return (
    <div className="px-5 py-4 border-t border-slate/10 bg-slate/5 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex flex-col gap-1.5">
          <StepBreadcrumb label="Awareness" value={awarenessLabel} />
          <p className="text-[15px] font-medium text-ink">What should these ads lead with?</p>
        </div>
        <button type="button" onClick={onBack} className="text-sm text-slate hover:text-ink transition-colors shrink-0">
          Back
        </button>
      </div>
      <p className="text-[13px] text-slate leading-snug mb-4">{recommended.reason}</p>
      <AdIntentChoice
        recommendedId={recommended.level}
        onSelect={onSelect}
        disabled={disabled}
        objective={objective}
      />
    </div>
  );
}
