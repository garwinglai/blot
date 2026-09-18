"use client";

import {
  SettingsSection, SettingField, SelectDrawer, DrawerField,
} from "@/components/features/ads/AdCampaign/CampaignDetailPage/SettingsKit";
import { placementsSummary } from "@/lib/ads/plan/adSetSummaries";
import { ATTRIBUTION_PRESETS, attributionKey } from "@/lib/ads/plan/attributionPresets";

const PLACEMENT_MODES = [
  {
    value: "automatic",
    label: "Advantage+ placements",
    description: "Meta delivers wherever the result is cheapest that hour — Feed, Reels, Stories, Marketplace and the rest.",
  },
  {
    value: "manual",
    label: "Manual placements",
    description: "Pick the surfaces yourself. It costs reach and rarely pays it back, but it is the only way to keep an ad off a placement its creative was never made for.",
  },
];

/**
 * Meta's "Placements" and "Optimization & delivery", which are two headings over
 * three fields, so they share a block here.
 *
 * Picking Advantage+ saves straight away; picking Manual opens the platform and
 * position picker, because that choice is a screen, not a value.
 */
export default function DeliverySection({
  adSet, metaObjective, isEditable, onSavePlacements, onEditPlacements, onSaveAttribution,
}) {
  const platforms = adSet?.targeting?.publisher_platforms;
  const manual = Array.isArray(platforms) && platforms.length > 0;
  // Attribution is a conversion-objective field. Meta does not offer the window
  // on reach or engagement buying, so showing it there would be a control that
  // changes nothing.
  const showAttribution = metaObjective === "OUTCOME_SALES" || metaObjective === "OUTCOME_LEADS";

  return (
    <>
      <SettingsSection title="Placements">
        <SettingField
          label="Placements"
          info="Where your ads can appear. Meta's own delivery reads every surface hour by hour and moves budget to the cheapest result, which beats a hand-picked list often enough that Blot leaves it on unless there is a reason."
        >
          <SelectDrawer
            title="Placements"
            description="Which surfaces Meta may deliver this ad set on."
            value={manual ? "manual" : "automatic"}
            options={PLACEMENT_MODES}
            disabled={!isEditable}
            onChange={(v) => (v === "manual" ? onEditPlacements() : onSavePlacements({ automatic: true }))}
          />
        </SettingField>
        {manual && (
          <SettingField label="Delivering on" info="The surfaces this ad set is currently limited to.">
            <DrawerField value={placementsSummary(adSet)} disabled={!isEditable} onOpen={onEditPlacements} />
          </SettingField>
        )}
      </SettingsSection>

      {showAttribution && (
        <SettingsSection title="Optimization &amp; delivery">
          <SettingField
            label="Attribution setting"
            info="How long after seeing or clicking an ad a conversion still counts as caused by it. This changes what gets counted as a result, never who sees the ad — a longer window reports more conversions from the same delivery."
          >
            <SelectDrawer
              title="Attribution setting"
              description="The window in which a conversion is credited back to this ad. It changes the reporting and what Meta optimizes toward, not the delivery itself."
              value={attributionKey(adSet?.attribution_window)}
              options={Object.entries(ATTRIBUTION_PRESETS).map(([key, preset]) => ({
                value: key,
                label: preset.label,
                description: preset.description || null,
              }))}
              disabled={!isEditable}
              onChange={onSaveAttribution}
            />
          </SettingField>
        </SettingsSection>
      )}
    </>
  );
}
