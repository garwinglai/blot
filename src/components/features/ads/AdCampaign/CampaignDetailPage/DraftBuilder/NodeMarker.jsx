"use client";

import { CheckIcon, ExclamationCircleIcon } from "@heroicons/react/16/solid";
import Tooltip from "@/components/ui/Tooltip";

/**
 * What a node in the builder tree is short of, in one glyph.
 *
 * Three states and no more:
 *   ⚠  something required is missing (says WHAT on hover)
 *   ✓  ready
 *   ◦  nothing required is missing, but nothing has been done either
 *
 * Plus a spinner while the answer is not in yet: slate while the draft loads,
 * plum while Blot is building this ad. The plum one is the same glyph as the
 * "Generating creatives" card, so the row and the card read as one event.
 *
 * ⚠️ ONE 16px SLOT, SMALLER GLYPHS. Every state sits in the same 16px box, so a swap
 * never moves the label. The marks inside are 14px or less with no filled disc: a
 * column of solid green circles was louder than the names beside it. The building
 * spinner still fills the slot, because it has to match the card.
 *
 * ⚠️ THE WARNING NAMES THE FIELDS. "Missing fields required" alone sends the
 * owner clicking through every section hunting for the blank — the tooltip
 * knows exactly which ones, so it says them.
 */
export const MARKER_SLOT = "shrink-0 inline-flex h-4 w-4 items-center justify-center";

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
      <span className={MARKER_SLOT} aria-label="Checking">
        <span className="h-3 w-3 rounded-full border-[1.5px] border-slate/25 border-t-slate/60 animate-spin" />
      </span>
    );
  }

  if (missing.length > 0) {
    const label = `Missing fields required: ${missing.map((m) => m.label).join(", ")}`;
    return (
      <Tooltip label={label}>
        {/* ⚠️ THE ONLY MARKER THAT GETS A HALO, BECAUSE IT IS THE ONLY ONE THAT
            NEEDS FINDING. Ready and untouched rows are read in passing; a blocked
            row is what someone is scanning the tree FOR, so it carries a filled
            apricot disc behind the glyph rather than sitting at the same weight
            as its neighbours. apricot-deep is the legible half of the pair in
            both themes — it is #9C4735 on light and #F4A798 on dark — so the
            glyph stays readable while the halo carries the colour. */}
        <span className={`${MARKER_SLOT} rounded-full bg-apricot/30`} role="img" aria-label={label}>
          <ExclamationCircleIcon className="h-4 w-4 text-apricot-deep" />
        </span>
      </Tooltip>
    );
  }

  if (complete) {
    return (
      <span className={MARKER_SLOT} role="img" aria-label="Ready">
        <CheckIcon className="h-3.5 w-3.5 text-sage-deep" />
      </span>
    );
  }

  return (
    <span className={MARKER_SLOT} aria-hidden="true">
      <span className="h-2.5 w-2.5 rounded-full border border-slate/40" />
    </span>
  );
}
