"use client";

import {
  SettingsSection, SettingField, SelectDrawer, DrawerField, ReadOnlyValue, MoreOptionsSection,
} from "@/components/features/ads/AdCampaign/CampaignDetailPage/SettingsKit";
import { placementsSummary } from "@/lib/ads/plan/adSetSummaries";
import { ATTRIBUTION_PRESETS, attributionKey } from "@/lib/ads/plan/attributionPresets";
import { incrementalAttributionEligibility } from "@/lib/ads/plan/incrementalAttribution";

/**
 * Meta's "Placements" and "Optimization & delivery", which are two headings over
 * two fields, so they share a block here.
 *
 * ⚠️ ONE ROW, ONE EDITOR. Placements used to be a mode dropdown here plus a
 * "Delivering on" row below it, both opening the same editor, which then asked
 * the mode a second time — three controls for one decision, and the editor's
 * answer could contradict the dropdown's. The row states where the ad set runs
 * and the editor owns the whole choice.
 *
 * ⚠️ THE MODEL IS THE DECISION; THE WINDOW IS A SETTING INSIDE ONE OF THEM. Standard and
 * incremental attribution answer different questions — "which ad touched this sale" versus
 * "would this sale have happened anyway" — and the click/view window only exists under the
 * first. So the model reads on the page and the window sits behind the disclosure, where it
 * stops being a thing everyone has to have an opinion about. An ad set running incremental
 * has no window at all, and the row says that rather than showing a value Meta is ignoring.
 */
export default function DeliverySection({
  adSet, metaObjective, isEditable, locks = null,
  onEditPlacements, onSaveAttribution, onSaveIncremental,
}) {
  // Placements stay editable on a live ad set and the change restarts learning. The
  // attribution window does not: Meta keeps it so every result it has reported is counted
  // the same way. See lib/ads/meta/liveEditability.
  const lock = (key) => locks?.[key] || null;
  // Attribution is a conversion-objective field. Meta does not offer the window
  // on reach or engagement buying, so showing it there would be a control that
  // changes nothing.
  const showAttribution = metaObjective === "OUTCOME_SALES" || metaObjective === "OUTCOME_LEADS";

  const incremental = Boolean(adSet?.incremental_attribution);
  const { eligible, reason } = incrementalAttributionEligibility({
    metaObjective,
    conversionLocation: adSet?.conversion_location,
    performanceGoal: adSet?.performance_goal || "CONVERSIONS",
  });

  return (
    <>
      <SettingsSection title="Placements">
        <SettingField
          label="Placements"
          lock={lock("placements")}
          info="Which parts of Facebook, Instagram and Meta's other apps your ads can appear in. Letting Meta choose usually costs less than picking by hand, because it checks every spot hour by hour and spends where results are cheapest."
        >
          <DrawerField value={placementsSummary(adSet)} disabled={!isEditable || !!lock("placements")} onOpen={onEditPlacements} />
        </SettingField>
      </SettingsSection>

      {showAttribution && (
        <SettingsSection title="Optimization &amp; delivery">
          <SettingField
            label="Attribution model"
            lock={lock("attribution")}
            info="How Meta decides a sale belongs to this ad. Standard credits the last ad someone saw or clicked before buying. Incremental holds back a group who never see the ad and credits only the extra sales, so it reports fewer conversions and they are the ones your spend actually caused."
          >
            <SelectDrawer
              title="Attribution model"
              description="Two different questions about the same sale. Neither changes who sees your ads — they change which sales get counted, and what Meta learns from."
              value={incremental ? "INCREMENTAL" : "STANDARD"}
              options={[
                {
                  value: "STANDARD",
                  label: "Standard",
                  description: "Credits the last ad someone saw or clicked within the window you set. The number every other tool compares against, and it counts sales that would have happened anyway.",
                },
                {
                  value: "INCREMENTAL",
                  label: "Incremental attribution",
                  disabled: !eligible,
                  description: reason
                    || "Meta keeps a group who never see the ad and counts only the difference. Expect a lower conversion count than standard: it is the same campaign measured honestly, not a worse one. It reads only what reaches Meta, so it is as good as your pixel and Conversions API data.",
                },
              ]}
              disabled={!isEditable || !!lock("attribution")}
              onChange={(v) => onSaveIncremental?.(v === "INCREMENTAL")}
            />
          </SettingField>

          <MoreOptionsSection compact label="More attribution options" defaultOpen={!incremental && !!adSet?.attribution_window}>
            <SettingField
              label="Attribution setting"
              lock={lock("attribution")}
              info="How long after someone sees or clicks your ad a sale still gets credited to it. A longer window credits more sales from the same ads, and it never changes who sees them."
            >
              {incremental ? (
                /* ⚠️ A RECORD, NOT A DISABLED PICKER. Under incremental there is no window —
                   the holdout comparison replaces it — so a greyed control still showing
                   "7-day click, 1-day view" would name a rule Meta is not applying. */
                <ReadOnlyValue>Not used — incremental attribution replaces the window</ReadOnlyValue>
              ) : (
                <SelectDrawer
                  title="Attribution setting"
                  description="The window in which a conversion is credited back to this ad. It changes the reporting and what Meta optimizes toward, not the delivery itself."
                  value={attributionKey(adSet?.attribution_window)}
                  options={Object.entries(ATTRIBUTION_PRESETS).map(([key, preset]) => ({
                    value: key,
                    label: preset.label,
                    description: preset.description || null,
                  }))}
                  disabled={!isEditable || !!lock("attribution")}
                  onChange={onSaveAttribution}
                />
              )}
            </SettingField>
          </MoreOptionsSection>
        </SettingsSection>
      )}
    </>
  );
}
