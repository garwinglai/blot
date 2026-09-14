"use client";

import { CheckIcon } from "@heroicons/react/24/solid";
import { ExclamationCircleIcon } from "@heroicons/react/24/solid";
import Tooltip from "@/components/ui/Tooltip";

/**
 * What a node in the builder tree is short of, in one glyph.
 *
 * Three states and no more:
 *   ⚠  something required is missing (says WHAT on hover)
 *   ✓  ready
 *   ◯  nothing required is missing, but nothing has been done either
 *
 * Plus a spinner while the answer is not in yet: slate while the draft loads,
 * plum while Blot is building this ad. The plum one is the same glyph as the
 * "Generating creatives" card, so the row and the card read as one event.
 * Every glyph is 16px, so a swap never moves the label.
 *
 * ⚠️ THE WARNING NAMES THE FIELDS. "Missing fields required" alone sends the
 * owner clicking through every section hunting for the blank — the tooltip
 * knows exactly which ones, so it says them.
 */
export default function NodeMarker({ missing = [], complete = false, loading = false, generating = false }) {
  // Ahead of the warning: an ad mid-build is missing its image by definition,
  // and a red mark on work that is under way reads as something gone wrong.
  if (generating) {
    return (
      <span
        className="shrink-0 w-4 h-4 rounded-full border-2 border-plum/25 border-t-plum animate-spin"
        role="img"
        aria-label="Building this ad"
      />
    );
  }

  if (loading) {
    return (
      <span
        className="shrink-0 w-4 h-4 rounded-full border-2 border-slate/25 border-t-slate/60 animate-spin"
        aria-label="Checking"
      />
    );
  }

  if (missing.length > 0) {
    const label = `Missing fields required: ${missing.map((m) => m.label).join(", ")}`;
    return (
      <Tooltip label={label}>
        <span className="shrink-0 inline-flex" role="img" aria-label={label}>
          <ExclamationCircleIcon className="w-4 h-4 text-apricot-deep" />
        </span>
      </Tooltip>
    );
  }

  if (complete) {
    return (
      <span
        className="shrink-0 w-4 h-4 rounded-full bg-sage flex items-center justify-center"
        role="img"
        aria-label="Ready"
      >
        <CheckIcon className="w-2.5 h-2.5 text-white" strokeWidth={3} />
      </span>
    );
  }

  return <span className="shrink-0 w-4 h-4 rounded-full border border-slate/25" aria-hidden="true" />;
}
