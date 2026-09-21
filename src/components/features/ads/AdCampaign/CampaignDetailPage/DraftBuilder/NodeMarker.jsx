"use client";

import { ExclamationCircleIcon } from "@heroicons/react/16/solid";
import Tooltip from "@/components/ui/Tooltip";

/**
 * What a node in the builder tree is SHORT OF, in one glyph — and nothing at all
 * when it is short of nothing.
 *
 * ⚠️ READY DRAWS NOTHING, DELIBERATELY. Every row used to carry a green check,
 * and since a finished draft means every row finished, the column said the same
 * thing on every line, in the one colour this surface uses nowhere else. A mark
 * that never varies is not a signal; it is decoration competing with the one
 * mark that does. So a finished tree is just its names, and the row that needs
 * something is the only thing in the rail wearing colour.
 *
 * ⚠️ THE 16px SLOT STAYS EVEN WHEN EMPTY. The label sits beside it, so a state
 * swap that changed the slot's width would move every name in the tree.
 *
 * The LIVE campaign's tree keeps its check (SetupStatusMarker) because there the
 * states are Active, Paused and Disapproved: the mark varies, so it informs.
 *
 * ⚠️ THE WARNING NAMES THE FIELDS. "Missing fields required" alone sends the
 * owner clicking through every section hunting for the blank — the tooltip knows
 * exactly which ones, so it says them.
 */
export const MARKER_SLOT = "shrink-0 inline-flex h-4 w-4 items-center justify-center";

export default function NodeMarker({ missing = [], loading = false, generating = false }) {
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
        {/* ⚠️ THE HALO IS WHAT MAKES IT FINDABLE, and it is now the only coloured
            thing in the tree. apricot-deep is the legible half of the pair in
            both themes — #9C4735 on light, #F4A798 on dark — so the glyph stays
            readable while the halo carries the colour. */}
        <span className={`${MARKER_SLOT} rounded-full bg-apricot/30`} role="img" aria-label={label}>
          <ExclamationCircleIcon className="h-4 w-4 text-apricot-deep" />
        </span>
      </Tooltip>
    );
  }

  return <span className={MARKER_SLOT} aria-hidden="true" />;
}
