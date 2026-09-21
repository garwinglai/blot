"use client";

import {
  SettingsSection, SettingField, SelectDrawer, DrawerField,
} from "@/components/features/ads/AdCampaign/CampaignDetailPage/SettingsKit";
import { placementsSummary } from "@/lib/ads/plan/adSetSummaries";
import { ATTRIBUTION_PRESETS, attributionKey } from "@/lib/ads/plan/attributionPresets";

/**
 * Meta's "Placements" and "Optimization & delivery", which are two headings over
 * two fields, so they share a block here.
 *
 * ⚠️ ONE ROW, ONE EDITOR. Placements used to be a mode dropdown here plus a
 * "Delivering on" row below it, both opening the same editor, which then asked
 * the mode a second time — three controls for one decision, and the editor's
 * answer could contradict the dropdown's. The row states where the ad set runs
 * and the editor owns the whole choice.
 */
export default function DeliverySection({
  adSet, metaObjective, isEditable, onEditPlacements, onSaveAttribution,
}) {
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
          <DrawerField value={placementsSummary(adSet)} disabled={!isEditable} onOpen={onEditPlacements} />
        </SettingField>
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
