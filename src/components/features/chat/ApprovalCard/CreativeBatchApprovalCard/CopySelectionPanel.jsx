"use client";

import CopyGroupSelector from "./CopyGroupSelector";

/**
 * Left panel: Blot copy requirements + grouped selectors for Primary text, Headlines, CTA.
 */
export default function CopySelectionPanel({
  summary,
  selections,
  onSelectionChange,
  onRegenerate,
  isRegenerating,
  hasRegen,
}) {
  if (!summary) return null;

  const primaryText = summary.primary_text || [];
  const headlines = summary.headlines || [];
  const ctas = summary.ctas || [];

  return (
    <div className="space-y-4">
      <p className="text-xs text-slate/80">
        Primary text 1–2 sentences · Headlines ≤40 chars · CTA from Meta types.
      </p>
      <CopyGroupSelector
        label="Primary text"
        items={primaryText}
        selectedIndex={selections.primaryIndex}
        onSelect={(i) => onSelectionChange({ ...selections, primaryIndex: i })}
      />
      <CopyGroupSelector
        label="Headlines"
        items={headlines}
        selectedIndex={selections.headlineIndex}
        onSelect={(i) => onSelectionChange({ ...selections, headlineIndex: i })}
      />
      <CopyGroupSelector
        label="CTA"
        items={ctas}
        selectedIndex={selections.ctaIndex}
        onSelect={(i) => onSelectionChange({ ...selections, ctaIndex: i })}
      />
      {hasRegen && (
        <button
          type="button"
          onClick={onRegenerate}
          disabled={isRegenerating}
          className="text-[10px] text-plum hover:text-plum/80 font-medium"
        >
          {isRegenerating ? "Regenerating…" : "Regenerate all"}
        </button>
      )}
    </div>
  );
}
