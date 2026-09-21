"use client";

import {
  SettingsSection, SettingField, SelectDrawer, ReadOnlyValue,
} from "@/components/features/ads/AdCampaign/CampaignDetailPage/SettingsKit";
import { optimizationEventOptions } from "@/lib/ads/plan/resolveOptimization";
import { labelEvent } from "@/lib/ads/plan/optimizationEventLabels";
import { usePixels } from "@/hooks/plan/usePixels";

const LOCATIONS = [
  { value: "WEBSITE", label: "Website", description: "They land on your site and fill the form there. The page does the qualifying, and your pixel already fires on it." },
  { value: "INSTANT_FORM", label: "Instant form", description: "They fill it inside Facebook without loading your site. Usually cheaper per lead, and usually qualifies less." },
];

/**
 * Meta's "Conversion" section: where the result happens, what Meta optimizes
 * toward, and which pixel event counts it.
 *
 * ⚠️ THE PIXEL IS EDITABLE AND IT LIVES HERE, BECAUSE THIS IS WHERE META KEEPS
 * IT. Meta carries the pixel in the ad set's `promoted_object`, so two ad sets
 * in one campaign can report to different pixels. It defaults to the ad
 * account's own default pixel, which is the right answer for almost everyone —
 * the list exists for the accounts that own several.
 */
export default function ConversionSection({
  adSet, plan, planData, destination, isLeads, metaObjective, isEditable,
  needsDestination = false, needsEvent = false,
  onSetDestination, onSaveEvent, onSavePixel,
}) {
  const isForm = destination === "INSTANT_FORM";
  const events = metaObjective ? optimizationEventOptions(metaObjective) : [];
  const isConversion = metaObjective === "OUTCOME_SALES" || metaObjective === "OUTCOME_LEADS";

  const { pixels, defaultPixelId, isLoading: pixelsLoading } = usePixels(isConversion ? plan?.id : null);
  const effectivePixelId = adSet?.pixel_id || planData?.pixel_id || defaultPixelId || "";

  return (
    <SettingsSection title="Conversion">
      <SettingField
        label="Conversion location"
        needed={needsDestination}
        info={isLeads
          ? "Where someone fills in their details. A form inside Facebook costs less per lead because nobody has to load your site, and for that same reason those leads are often less serious."
          : "Forms inside Facebook are only available under the Leads objective, so this campaign sends people to your site."}
      >
        {isLeads ? (
          <SelectDrawer
            title="Conversion location"
            description="Where the lead is captured. This changes what Meta optimizes for and what each ad needs before it can launch."
            value={isForm ? "INSTANT_FORM" : "WEBSITE"}
            options={LOCATIONS}
            disabled={!isEditable}
            onChange={onSetDestination}
          />
        ) : (
          <ReadOnlyValue>Website</ReadOnlyValue>
        )}
      </SettingField>

      <SettingField
        label="Performance goal"
        info="What Meta spends your budget trying to get. Blot sets it from your objective and conversion event, because Meta only allows certain combinations."
      >
        <ReadOnlyValue>
          {isConversion ? "Maximize number of conversions" : `Maximize ${labelEvent(adSet?.optimization_event).toLowerCase()}`}
        </ReadOnlyValue>
      </SettingField>

      {isConversion && (
        <SettingField
          label="Pixel"
          info="The tracking code on your site that tells Meta when someone buys or signs up. Meta stores it on the ad set, so two ad sets in one campaign can use different ones."
        >
          {pixels.length > 0 ? (
            <SelectDrawer
              title="Pixel"
              description="Which dataset counts this ad set's conversions. Meta learns from what this pixel has already seen, so a pixel with history usually starts cheaper than a fresh one."
              value={String(effectivePixelId)}
              options={pixels.map((px) => ({
                value: String(px.id),
                label: px.name || String(px.id),
                description: px.id === defaultPixelId ? "Your account's default pixel." : `Pixel ${px.id}`,
              }))}
              disabled={!isEditable}
              onChange={(id) => onSavePixel(id || null)}
            />
          ) : (
            <ReadOnlyValue>
              {effectivePixelId ? `Pixel ${effectivePixelId}` : pixelsLoading ? "Loading your pixels…" : "Not connected yet"}
            </ReadOnlyValue>
          )}
        </SettingField>
      )}

      {events.length > 1 && (
        <SettingField
          label="Conversion event"
          needed={needsEvent}
          info="The action that counts as a result. Picking an earlier one, like an add to cart instead of a purchase, gives Meta more to learn from but tells it less about who actually buys. Worth doing only when your budget cannot produce enough purchases."
        >
          <SelectDrawer
            title="Conversion event"
            description="The action Meta optimizes toward and counts as a result. Pick the one closest to revenue that your budget can produce enough of."
            value={adSet?.optimization_event || ""}
            options={events.map((e) => ({ value: e, label: labelEvent(e), description: eventNote(e) }))}
            disabled={!isEditable}
            onChange={onSaveEvent}
          />
        </SettingField>
      )}
    </SettingsSection>
  );
}

/** One line on what optimizing for each event actually buys you. */
function eventNote(event) {
  switch (event) {
    case "PURCHASE": return "Closest to revenue. Needs enough sales a week for Meta to learn from.";
    case "ADD_TO_CART": return "More frequent than a purchase, so it learns faster on a small budget. Not everyone who adds to cart buys.";
    case "INITIATED_CHECKOUT": return "Between the two. Good when purchases are too rare to learn from.";
    case "LEAD": return "A completed form. The standard result for a leads campaign.";
    case "COMPLETE_REGISTRATION": return "An account or signup, when that matters more than a raw lead.";
    case "VIEW_CONTENT": return "Cheapest and weakest. A last resort when nothing further down fires often enough.";
    default: return null;
  }
}
