"use client";

import { useState } from "react";
import { SettingsSection, SettingField, ReadOnlyValue, DrawerField } from "@/components/features/ads/AdCampaign/CampaignDetailPage/SettingsKit";
import TrackingParamsEditor from "@/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/PlanContext/editors/TrackingParamsEditor";
import TrackingParamsSummary from "@/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/PlanContext/editors/TrackingParamsSummary";
import { formatTrackingParams } from "@/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/PlanContext/editors/TrackingParamsEditor";
import { buildTrackingParamsUpdate } from "@/lib/ads/plan/planEditTransforms";
import { getPlanPixelId } from "@/lib/ads/plan/planAccessors";
import { getAdSets, getCreativeAdSetIndex } from "@/lib/ads/plan/adSetAccessors";
import { resolveAdSetEvent } from "@/lib/ads/plan/resolveOptimization";
import { labelEvent } from "@/lib/ads/plan/optimizationEventLabels";
import { usePlanUpdate } from "@/hooks/plan/usePlanUpdate";

/**
 * What this ad's clicks and conversions get counted against — Meta's "Tracking"
 * block on the ad.
 *
 * ⚠️ URL PARAMETERS ARE EDITED HERE BECAUSE META WRITES THEM HERE. `url_tags` is
 * a field on the AD, not the campaign, and its value already differs per ad
 * ({ad} resolves to the ad's angle). Editing it on the campaign meant editing a
 * template on the one page that could never show what any ad would actually
 * send.
 *
 * ⚠️ ONE TEMPLATE STILL SERVES EVERY AD, AND THE FIELD SAYS SO. Blot keeps a
 * single set of parameters per campaign so tracking works with no setup. Saving
 * here changes it for every ad in the campaign, which is worth stating plainly
 * rather than letting someone discover it on ad four.
 *
 * ⚠️ THE EVENT IS READ THROUGH resolveAdSetEvent, THE SAME FUNCTION THE PUSH
 * USES. Reading the stored field directly is how a page comes to name an event
 * that Meta was never sent. The pixel is the ad set's (Meta keeps it in
 * promoted_object), so it reads here and is chosen there.
 */
export default function AdTrackingSection({ creative, plan, planId, planData, campaignName, isEditable = true }) {
  const [open, setOpen] = useState(false);
  // The ad page is not handed the id the plan was cached under, so the updater
  // matches the key by shape. Same optimistic write as campaign and ad set.
  const savePlan = usePlanUpdate({ plan: plan || { id: planId, plan_data: planData } });

  const adSetIndex = getCreativeAdSetIndex(creative, planData);
  const adSet = getAdSets(planData)[adSetIndex] || null;
  const pixelId = adSet?.pixel_id || getPlanPixelId(planData);
  const resolved = adSet ? resolveAdSetEvent(planData, adSet) : null;
  const eventLabel = resolved?.customEvent || (resolved?.event ? labelEvent(resolved.event) : null);

  return (
    <SettingsSection title="Tracking">
      <SettingField
        label="Website events"
        info={pixelId
          ? `Sales and signups from this ad are counted by pixel ${pixelId}. The pixel belongs to the ad set, so you change it there.`
          : "Pick a pixel on this ad's ad set and Meta can start counting the sales and signups it brings in."}
      >
        <ReadOnlyValue>{eventLabel || "No conversion event yet"}</ReadOnlyValue>
      </SettingField>

      <SettingField
        label="URL parameters"
        info="Extra text added to this ad's link so you can tell its clicks apart in Google Analytics. Every ad carries its own id, so two similar ads never blur into one line in your reports."
      >
        <DrawerField
          value={formatTrackingParams(planData)}
          disabled={!isEditable}
          onOpen={() => setOpen(true)}
        />
        {/* The rows themselves, under the control rather than inside it: the
            control truncates, and "4 parameters" on its own never said WHICH.
            The block sets its own type and ground — see TrackingParamsSummary. */}
        <div className="mt-1.5">
          <TrackingParamsSummary planData={planData} campaignName={campaignName} />
        </div>
      </SettingField>

      <TrackingParamsEditor
        isOpen={open}
        onClose={() => setOpen(false)}
        planData={planData}
        onSave={(rows) => savePlan(buildTrackingParamsUpdate(planData, rows))}
      />
    </SettingsSection>
  );
}
