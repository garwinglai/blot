"use client";

import { useState } from "react";
import { SettingsSection, SettingField, DrawerField, SelectDrawer } from "@/components/features/ads/AdCampaign/CampaignDetailPage/SettingsKit";
import TrackingParamsEditor from "@/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/PlanContext/editors/TrackingParamsEditor";
import TrackingParamsSummary from "@/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/PlanContext/editors/TrackingParamsSummary";
import { formatTrackingParams } from "@/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/PlanContext/editors/TrackingParamsEditor";
import { buildTrackingParamsUpdate } from "@/lib/ads/plan/planEditTransforms";
import { buildAdSetPixelUpdate } from "@/lib/ads/plan/adSetEditTransforms";
import { getPlanPixelId } from "@/lib/ads/plan/planAccessors";
import { getAdSets, getCreativeAdSetIndex } from "@/lib/ads/plan/adSetAccessors";
import { resolveAdSetEvent } from "@/lib/ads/plan/resolveOptimization";
import { labelEvent } from "@/lib/ads/plan/optimizationEventLabels";
import { usePlanUpdate } from "@/hooks/plan/usePlanUpdate";
import { useAdFormSource, useFieldLock } from "../adFormSource";
import { AD_FIELDS } from "@/lib/ads/meta/liveEditability";
import { usePixels } from "@/hooks/plan/usePixels";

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
 * ⚠️ WEBSITE EVENTS IS A CONTROL NOW, NOT A SENTENCE POINTING SOMEWHERE ELSE. It used to
 * read the event and say "the pixel belongs to the ad set, so you change it there" — true,
 * and a dead end on the page where someone is checking whether this ad will be counted at
 * all. Ads Manager puts the dataset picker right here, so the row opens one. It still WRITES
 * to the ad set, because that is where Meta keeps the pixel (promoted_object), and the
 * drawer says so rather than hiding that the change reaches every ad in that ad set.
 *
 * ⚠️ THE EVENT IS READ THROUGH resolveAdSetEvent, THE SAME FUNCTION THE PUSH
 * USES. Reading the stored field directly is how a page comes to name an event
 * that Meta was never sent.
 */
export default function AdTrackingSection({ creative, plan, planId, planData, campaignName, isEditable: editable = true }) {
  // A live ad (Setup tab) reads these but cannot change them. See adFormSource.
  const lock = useFieldLock(AD_FIELDS.TRACKING);
  const isEditable = editable && !lock;
  // Blot does not read a live ad's URL parameters back from Meta, so a live ad
  // shows the pixel only rather than a "0 parameters" that may be false.
  const { live } = useAdFormSource();
  const [open, setOpen] = useState(false);
  // The ad page is not handed the id the plan was cached under, so the updater
  // matches the key by shape. Same optimistic write as campaign and ad set.
  const savePlan = usePlanUpdate({ plan: plan || { id: planId, plan_data: planData } });

  const adSetIndex = getCreativeAdSetIndex(creative, planData);
  const adSet = getAdSets(planData)[adSetIndex] || null;
  const pixelId = adSet?.pixel_id || getPlanPixelId(planData);
  const resolved = adSet ? resolveAdSetEvent(planData, adSet) : null;
  const eventLabel = resolved?.customEvent || (resolved?.event ? labelEvent(resolved.event) : null);

  const { pixels, defaultPixelId, isLoading } = usePixels(plan?.id || planId || null);
  const pixelName = pixels.find((px) => String(px.id) === String(pixelId))?.name || null;

  return (
    <SettingsSection title="Tracking">
      <SettingField
        lock={lock}
        label="Website events"
        info="The dataset that counts the sales and signups this ad brings in. Meta stores it on the ad set, so choosing a different one moves every ad in this ad set with it."
      >
        {pixels.length > 0 ? (
          <SelectDrawer
            title="Website events"
            description="Which pixel counts this ad's conversions. Meta learns from what the pixel has already seen, so one with history usually starts cheaper than a fresh one. This is the ad set's setting — every ad in it reports to the same dataset."
            value={String(pixelId || defaultPixelId || "")}
            options={pixels.map((px) => ({
              value: String(px.id),
              label: px.name || `Pixel ${px.id}`,
              description: String(px.id) === String(defaultPixelId)
                ? `Pixel ID: ${px.id} · your account's default`
                : `Pixel ID: ${px.id}`,
            }))}
            display={trackingDisplay({ pixelName, pixelId, eventLabel, isLoading })}
            disabled={!isEditable || adSetIndex < 0}
            onChange={(id) => savePlan(buildAdSetPixelUpdate(planData, adSetIndex, id || null))}
          />
        ) : (
          <DrawerField value={trackingDisplay({ pixelName, pixelId, eventLabel, isLoading })} disabled />
        )}
      </SettingField>

      {!live && (
        <>
          <SettingField
            lock={lock}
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
        </>
      )}
    </SettingsSection>
  );
}

/**
 * The row's own line: what counts, and what it counts.
 *
 * ⚠️ "LOADING" IS NOT "NOT CONNECTED". The pixel list arrives a beat after the page, and
 * calling that gap "Not connected yet" tells an owner their tracking is broken at the exact
 * moment they are checking whether it works.
 */
function trackingDisplay({ pixelName, pixelId, eventLabel, isLoading }) {
  if (!pixelId) return isLoading ? "Loading your datasets…" : "No pixel connected yet";
  const who = pixelName || `Pixel ${pixelId}`;
  return eventLabel ? `${who} · ${eventLabel}` : who;
}
