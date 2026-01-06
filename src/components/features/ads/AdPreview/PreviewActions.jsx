"use client";

import { Button } from "@/components/ui";
import { ArrowRightIcon } from "@heroicons/react/24/outline";

/**
 * Action buttons for ad preview: Regenerate and Next
 * Simplified flow - Next auto-decomposes then opens editor
 */
export default function PreviewActions({
  onRegenerate,
  onNext,
  onNewAd,
  isDecomposing,
}) {
  return (
    <div className="flex items-center justify-between">
      {/* Left side: New Ad */}
      <Button variant="ghost" onClick={onNewAd} disabled={isDecomposing}>
        Start Over
      </Button>

      {/* Right side: Regenerate and Next */}
      <div className="flex gap-3">
        <Button variant="outline" onClick={onRegenerate} disabled={isDecomposing}>
          Regenerate
        </Button>

        <Button variant="primary" onClick={onNext} disabled={isDecomposing}>
          {isDecomposing ? (
            "Processing..."
          ) : (
            <>
              Next
              <ArrowRightIcon className="w-4 h-4 ml-1" />
            </>
          )}
        </Button>
      </div>
    </div>
  );
}
