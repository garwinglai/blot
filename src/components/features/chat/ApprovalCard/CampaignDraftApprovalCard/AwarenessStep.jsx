"use client";

import { useState } from "react";
import { AwarenessDirectionChoice } from "../../AwarenessDirectionChoice";
import { StepBreadcrumb } from "./StepBreadcrumb";

export default function AwarenessStep({ recommended, onSelect, onBack, disabled }) {
  const [selectedLabel, setSelectedLabel] = useState(null);

  return (
    <div className="px-5 py-4 border-t border-slate/10 bg-slate/5 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex flex-col gap-1.5">
          <StepBreadcrumb label="Selected" value={selectedLabel} />
          <p className="text-[15px] font-medium text-ink">What direction do you want these ads to go?</p>
        </div>
        <button type="button" onClick={onBack} className="text-sm text-slate hover:text-ink transition-colors shrink-0">
          Back
        </button>
      </div>
      <p className="text-[13px] text-slate leading-snug">{recommended.reason}</p>
      <AwarenessDirectionChoice
        recommendedId={recommended.level}
        onSelect={onSelect}
        onSelectionChange={(opt) => setSelectedLabel(opt?.label ?? null)}
        disabled={disabled}
        confirmLabel="Next"
      />
    </div>
  );
}
