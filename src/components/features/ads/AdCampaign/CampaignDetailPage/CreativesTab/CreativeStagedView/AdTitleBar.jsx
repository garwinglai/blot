"use client";

import { buildAdName } from "@/lib/ads/plan/naming";

/**
 * Title row for a focused ad: the ad's name on the left, action buttons on the
 * right. "Regenerate ad" is passed in as `children` (only the started preview
 * has it).
 *
 * The name is read only here. Renaming, moving to another ad set and deleting
 * all live in the pencil on the ad's row in the builder's tree, so the three things
 * you do TO an ad sit in one place instead of spread across its pages.
 *
 * Shared by CreativePreviewArea (started ads) and CreativeEmptyPane (unstarted
 * boxes) so both surfaces title the ad the same way. `planData` carries the launch
 * date once the campaign is live, so a launched ad keeps the date it launched with.
 */
export default function AdTitleBar({ creative, planData = null, readOnly = false, children = null }) {
  return (
    <div className="shrink-0 px-4 pt-4 pb-1 min-w-0 flex items-center justify-between gap-3">
      <h3 className="min-w-0 truncate text-[13px] font-semibold text-ink">{buildAdName(creative, { planData })}</h3>
      {!readOnly && children && (
        <div className="shrink-0 flex items-center gap-2">{children}</div>
      )}
    </div>
  );
}
