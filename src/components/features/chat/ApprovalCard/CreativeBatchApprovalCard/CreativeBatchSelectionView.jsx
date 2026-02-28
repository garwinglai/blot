"use client";

import CopySelectionPanel from "./CopySelectionPanel";
import CreativeBatchFeedPreview from "./CreativeBatchFeedPreview";

/**
 * Combined copy selection panel + feed preview with optional Back to Intent button.
 */
export default function CreativeBatchSelectionView({
  summary,
  selections,
  onSelectionChange,
  onRegenerate,
  isRegenerating,
  hasRegen,
  onGoBackToIntent,
  disabled,
}) {
  const hasSummary = summary && typeof summary === "object";

  if (!hasSummary) {
    return <p className="text-slate text-xs">Review creative batch</p>;
  }

  return (
    <div className="flex flex-col gap-3">
      {onGoBackToIntent && (
        <div className="flex justify-end shrink-0">
          <button
            type="button"
            onClick={onGoBackToIntent}
            disabled={disabled}
            className="text-sm text-slate hover:text-ink transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Back to intent
          </button>
        </div>
      )}
      <div className="flex gap-4">
        <div className="flex-1 min-w-0 text-xs">
          <CopySelectionPanel
            summary={summary}
            selections={selections}
            onSelectionChange={onSelectionChange}
            onRegenerate={onRegenerate}
            isRegenerating={isRegenerating}
            hasRegen={hasRegen}
          />
        </div>
        <CreativeBatchFeedPreview summary={summary} selections={selections} />
      </div>
    </div>
  );
}
