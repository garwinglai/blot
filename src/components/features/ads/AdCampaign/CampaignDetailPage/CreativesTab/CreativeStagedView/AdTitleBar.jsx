"use client";

import { buildAdName } from "@/lib/ads/plan/naming";
import { PaneHeader } from "@/components/features/ads/AdCampaign/CampaignDetailPage/SettingsKit";
import { overrideFor } from "@/components/features/ads/AdCampaign/CampaignDetailPage/DraftBuilder/nodeEdit";
import { renameAd } from "@/components/features/ads/AdCampaign/CampaignDetailPage/DraftBuilder/nodeRequests";

/**
 * Title row for a focused ad: which ad it is, what it is called, and the action
 * buttons on the right. "Regenerate ad" is passed in as `children` (only the
 * started preview has it).
 *
 * ⚠️ THE ORDINAL LEADS, THE NAME SITS UNDER IT — the same shape the campaign and
 * ad set panes use ("Campaign" / its name, "Ad set 2" / its name). Clicking down
 * the tree should land on the same kind of page each time, and the ad was the
 * one node that opened with only a name, so nothing said which of the campaign's
 * ads you were looking at.
 *
 * ⚠️ AN UNBUILT AD IS NAMED AFTER ITS ORDINAL, so the two lines would read "Ad 3"
 * twice. buildAdName falls back to "Ad N" until the ad has an angle, so until then
 * the ordinal is the heading alone (still click-to-rename) and the label drops.
 *
 * ⚠️ THE NAME IS EDITED BY CLICKING IT, THROUGH THE SAME WRITE THE TREE'S PENCIL
 * USES (renameAd + overrideFor). Two affordances, one path: the pencil still
 * carries move and delete, which do not belong on a title.
 *
 * Shared by CreativePreviewArea (started ads) and CreativeEmptyPane (unstarted
 * boxes) so both surfaces title the ad the same way. `planData` carries the launch
 * date once the campaign is live, so a launched ad keeps the date it launched with.
 */
export default function AdTitleBar({ creative, planId = null, planData = null, readOnly = false, scrolled = false, children = null }) {
  const ordinal = `Ad ${(creative?.ad_index ?? 0) + 1}`;
  const name = buildAdName(creative, { planData });
  const autoName = buildAdName({ ...creative, name_override: null }, { planData });
  const adIndex = creative?.ad_index;
  const canRename = !readOnly && planId && Number.isInteger(adIndex);
  const unnamed = name === ordinal;

  // The draft ad pane has no pane inset of its own (its form scrolls under the
  // title), so the header brings its own, kept tight because it never scrolls away.
  // ⚠️ THE EDGE SHOWS ONLY ONCE THE FORM IS UNDER IT. Every form section draws its own top
  // rule, so a standing border here sat a few pixels above the first one: two lines.
  return (
    <PaneHeader
      className={`shrink-0 border-b px-4 pb-2.5 pt-3 transition-colors ${scrolled ? "border-hairline" : "border-transparent"}`}
      title={unnamed ? null : ordinal}
      name={{
        value: unnamed ? "" : name,
        display: name,
        placeholder: autoName,
        disabled: !canRename,
        title: "Click to rename this ad",
        onSave: (next) => renameAd(planId, adIndex, overrideFor(next, autoName)),
      }}
      actions={children}
      centerActions
    />
  );
}
