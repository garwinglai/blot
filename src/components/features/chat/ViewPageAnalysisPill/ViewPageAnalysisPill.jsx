"use client";

import { MagnifyingGlassCircleIcon } from "@heroicons/react/24/outline";
import ComposerPill from "@/components/features/chat/ComposerPill";
import { ageShort, ageInWords } from "@/lib/utils/ageInWords";

/**
 * "View Page Analysis" — opens the landing-page read Blot did while building the campaign.
 * The chat reply keeps the fatal findings. Everything else waits here.
 *
 * The label says "Page", not "Landing page" or "Audit", so it fits the row beside "View Draft".
 */
export default function ViewPageAnalysisPill({ onClick, viewed = false, analyzedAt = null }) {
  /**
   * ⚠️ The age rides on the pill because the model reply does not reliably say a
   * build reused an older page read. A bare pill means the read is from this turn.
   */
  const age = ageShort(analyzedAt);
  return (
    <ComposerPill
      icon={MagnifyingGlassCircleIcon}
      label="View Page Analysis"
      badge={age}
      ariaLabel={age ? `View the landing page analysis, read ${ageInWords(analyzedAt)}` : "View the landing page analysis"}
      onClick={onClick}
      viewed={viewed}
    />
  );
}
