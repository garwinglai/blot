"use client";

import { buildAdName } from "@/lib/ads/plan/naming";
import { EditableName } from "@/components/features/ads/AdCampaign/CampaignDetailPage/SettingsKit";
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
 * twice. buildAdName falls back to "Ad N" until the ad has an angle; when it
 * does, the second line says what is true instead of repeating the first.
 *
 * ⚠️ THE NAME IS EDITED BY CLICKING IT, THROUGH THE SAME WRITE THE TREE'S PENCIL
 * USES (renameAd + overrideFor). Two affordances, one path: the pencil still
 * carries move and delete, which do not belong on a title.
 *
 * Shared by CreativePreviewArea (started ads) and CreativeEmptyPane (unstarted
 * boxes) so both surfaces title the ad the same way. `planData` carries the launch
 * date once the campaign is live, so a launched ad keeps the date it launched with.
 */
export default function AdTitleBar({ creative, planId = null, planData = null, readOnly = false, children = null }) {
  const ordinal = `Ad ${(creative?.ad_index ?? 0) + 1}`;
  const name = buildAdName(creative, { planData });
  const autoName = buildAdName({ ...creative, name_override: null }, { planData });
  const adIndex = creative?.ad_index;
  const canRename = !readOnly && planId && Number.isInteger(adIndex);

  return (
    <div className="shrink-0 px-4 pt-4 pb-1 min-w-0 flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h3 className="truncate text-[15px] font-semibold text-ink">{ordinal}</h3>
        <div className="mt-0.5 text-[12.5px] text-slate">
          <EditableName
            value={name === ordinal ? "" : name}
            display={name === ordinal ? "Not built yet" : name}
            placeholder={autoName}
            disabled={!canRename}
            title="Click to rename this ad"
            onSave={(next) => renameAd(planId, adIndex, overrideFor(next, autoName))}
          />
        </div>
      </div>
      {!readOnly && children && (
        <div className="shrink-0 flex items-center gap-2">{children}</div>
      )}
    </div>
  );
}
