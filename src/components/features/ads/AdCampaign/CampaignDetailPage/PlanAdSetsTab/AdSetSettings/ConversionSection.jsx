"use client";

import {
  SettingsSection, SettingField, SelectDrawer, ReadOnlyValue,
} from "@/components/features/ads/AdCampaign/CampaignDetailPage/SettingsKit";
import { optimizationEventOptions } from "@/lib/ads/plan/resolveOptimization";
import { labelEvent } from "@/lib/ads/plan/optimizationEventLabels";
import { usePixels } from "@/hooks/plan/usePixels";

/**
 * The two goals a Sales ad set can genuinely choose between.
 *
 * ⚠️ VALUE NEEDS THE PIXEL TO SEND A VALUE, AND THE OPTION SAYS SO. A Purchase event with no
 * `value` parameter gives Meta nothing to maximise, so it falls back to behaving like volume
 * optimisation while the page claims otherwise — a setting that reads as a strategy and acts
 * as a no-op. Blot cannot see inside the pixel's payloads from here, so it states the
 * requirement rather than pretending to have checked it.
 */
const PERFORMANCE_GOALS = [
  {
    value: "CONVERSIONS",
    label: "Maximize number of conversions",
    description: "The most purchases your budget can buy, whatever each one is worth. The right default for most stores.",
  },
  {
    value: "VALUE",
    label: "Maximize value of conversions",
    description: "Meta chases bigger orders rather than more of them, so you may get fewer sales for higher revenue. Needs your pixel to send the value of each purchase, and enough of them for Meta to learn the difference.",
  },
];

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
  adSet, plan, planData, destination, isLeads, metaObjective, isEditable, locks = null,
  needsDestination = false, needsEvent = false,
  onSetDestination, onSaveEvent, onSavePixel, onSaveGoal,
}) {
  // On a LIVE ad set every field in this section is fixed: Meta will not change what it has
  // been learning to produce. Keyed by AD_SET_FIELDS (lib/ads/meta/liveEditability).
  const lock = (key) => locks?.[key] || null;
  const isForm = destination === "INSTANT_FORM";
  const events = metaObjective ? optimizationEventOptions(metaObjective) : [];
  const isConversion = metaObjective === "OUTCOME_SALES" || metaObjective === "OUTCOME_LEADS";
  // Leads have no per-result value for Meta to maximise, so the choice is Sales-only.
  const isSales = metaObjective === "OUTCOME_SALES";
  const goal = adSet?.performance_goal === "VALUE" ? "VALUE" : "CONVERSIONS";

  const { pixels, defaultPixelId, isLoading: pixelsLoading } = usePixels(isConversion ? plan?.id : null);
  const effectivePixelId = adSet?.pixel_id || planData?.pixel_id || defaultPixelId || "";

  return (
    <SettingsSection title="Conversion">
      <SettingField
        label="Conversion location"
        needed={needsDestination}
        lock={lock("conversion_location")}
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
            disabled={!isEditable || !!lock("conversion_location")}
            onChange={onSetDestination}
          />
        ) : (
          <ReadOnlyValue>Website</ReadOnlyValue>
        )}
      </SettingField>

      {/* ⚠️ EDITABLE ONLY WHERE THERE IS A REAL SECOND ANSWER, WHICH IS SALES. Meta's full
          list under a conversion objective also has link clicks, landing page views, reach
          and impressions — step-downs that stop the campaign optimising for the outcome the
          owner picked one field above. Someone who wants link clicks picks the Traffic
          objective; offering them here is how a sales campaign quietly stops chasing sales.
          Value optimisation is different: it is still buying purchases, it just buys the
          bigger ones, and on a store with a spread of order sizes that is a genuine call.
          Above the funnel the goal IS the conversion event, already a field on this page, so
          a second control for the same decision would be a control that can disagree. */}
      <SettingField
        label="Performance goal"
        lock={lock("performance_goal")}
        info={isSales
          ? "What Meta spends your budget trying to get. Chasing the number of purchases wins more orders; chasing their value wins fewer, bigger ones. Only worth switching if your order sizes vary a lot and your pixel sends the value of each purchase."
          : "What Meta spends your budget trying to get. It follows from your objective and conversion event, because Meta only allows certain combinations."}
      >
        {isSales ? (
          <SelectDrawer
            title="Performance goal"
            description="What Meta optimises delivery toward. Both buy purchases; they differ in which purchases Meta goes looking for."
            value={goal}
            options={PERFORMANCE_GOALS}
            disabled={!isEditable || !!lock("performance_goal")}
            onChange={onSaveGoal}
          />
        ) : (
          <ReadOnlyValue>
            {isConversion ? "Maximize number of conversions" : `Maximize ${labelEvent(adSet?.optimization_event).toLowerCase()}`}
          </ReadOnlyValue>
        )}
      </SettingField>

      {isConversion && (
        <SettingField
          label="Pixel"
          lock={lock("pixel")}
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
              disabled={!isEditable || !!lock("pixel")}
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
          lock={lock("conversion_event")}
          info="The action that counts as a result. Picking an earlier one, like an add to cart instead of a purchase, gives Meta more to learn from but tells it less about who actually buys. Worth doing only when your budget cannot produce enough purchases."
        >
          <SelectDrawer
            title="Conversion event"
            description="The action Meta optimizes toward and counts as a result. Pick the one closest to revenue that your budget can produce enough of."
            value={adSet?.optimization_event || ""}
            options={events.map((e) => ({ value: e, label: labelEvent(e), description: eventNote(e) }))}
            disabled={!isEditable || !!lock("conversion_event")}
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
