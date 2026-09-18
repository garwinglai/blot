"use client";

import {
  SettingsSection, SettingField, InlineToggle, DrawerField, SelectDrawer, ReadOnlyValue,
} from "@/components/features/ads/AdCampaign/CampaignDetailPage/SettingsKit";
import { ageSummary, regionSummary, interestsSummary, languagesSummary } from "@/lib/ads/plan/adSetSummaries";
import { customAudiencesSummary } from "@/lib/ads/plan/customAudienceOptions";

const AGES = Array.from({ length: 48 }, (_, i) => i + 18);
const ageOptions = (max = false) => AGES.map((a) => ({
  value: String(a),
  label: max && a >= 65 ? "65+" : String(a),
}));

/**
 * Meta's "Audience", in Meta's order: Advantage+ first, then the controls it
 * still honours, then the suggestions it delivers past.
 *
 * ⚠️ AGE READS DIFFERENTLY UNDER ADVANTAGE+. Meta treats a hand-set range as a
 * constraint it will not go below, and Blot's rule is that the buyer is for the
 * creative, not the targeting — so with Advantage+ on, the range is shown as the
 * full span rather than as an input inviting a narrowing that costs delivery.
 */
export default function AudienceSection({
  adSet, isEditable, needsRegion = false,
  onSaveAudience, onEditRegion, onEditInterests, onEditCustomAudiences, onEditLanguages,
}) {
  const t = adSet?.targeting || {};
  const advantage = t.advantage_audience !== false;

  const saveAge = (field) => (value) => {
    const n = Number(value);
    onSaveAudience({
      advantage: false,
      ageMin: field === "min" ? n : (t.age_min ?? 18),
      ageMax: field === "max" ? n : (t.age_max ?? 65),
      genders: t.genders,
    });
  };

  return (
    <SettingsSection title="Audience">
      <SettingField
        label="Advantage+ audience"
        info="Meta finds buyers from your pixel history and your creative, treating anything you set below as a starting point it can deliver past. Turn it off and Meta will not look beyond what you picked, which makes a narrow selection a hard ceiling on delivery."
      >
        <InlineToggle
          id="adset-advantage"
          label={advantage ? "On" : "Off"}
          checked={advantage}
          disabled={!isEditable}
          onChange={(on) => onSaveAudience(on ? { advantage: true } : {
            advantage: false, ageMin: t.age_min ?? 18, ageMax: t.age_max ?? 65, genders: t.genders,
          })}
        />
      </SettingField>

      <SettingField
        label="Locations"
        needed={needsRegion}
        info="Where the people seeing this ad are. A radius around an address is for businesses people travel to; states or a country are for anyone you can ship to or serve remotely."
      >
        <DrawerField value={regionSummary(adSet)} disabled={!isEditable} onOpen={onEditRegion} />
      </SettingField>

      <div className="grid grid-cols-2 gap-3">
        <SettingField
          label="Age"
          info="Meta treats a hand-set range as a floor it will not go below. With Advantage+ on, Blot leaves it at the full span so delivery is not capped before it has learned who actually buys."
        >
          {advantage ? (
            <ReadOnlyValue>{ageSummary(adSet)}</ReadOnlyValue>
          ) : (
            <div className="flex items-center gap-2">
              <SelectDrawer
                title="Minimum age"
                description="The youngest person Meta may show this ad to."
                value={String(t.age_min ?? 18)}
                options={ageOptions()}
                disabled={!isEditable}
                onChange={saveAge("min")}
              />
              <span className="shrink-0 text-[12.5px] text-slate">to</span>
              <SelectDrawer
                title="Maximum age"
                description="The oldest person Meta may show this ad to."
                value={String(t.age_max ?? 65)}
                options={ageOptions(true)}
                disabled={!isEditable}
                onChange={saveAge("max")}
              />
            </div>
          )}
        </SettingField>

        <SettingField
          label="Languages"
          info="Only shows the ad to people whose Facebook or Instagram is set to these languages. Leave it empty unless your copy only works in one."
        >
          <DrawerField value={languagesSummary(adSet)} disabled={!isEditable} onOpen={onEditLanguages} />
        </SettingField>
      </div>

      <SettingField
        label="Audience suggestions"
        info="Interests and behaviours as a starting point for Meta. With Advantage+ on it delivers past these once it learns who converts, so they shape the first few days rather than the whole run."
      >
        <DrawerField value={interestsSummary(adSet)} disabled={!isEditable} onOpen={onEditInterests} />
      </SettingField>

      <SettingField
        label="Custom audiences"
        info="Lists you already own — past buyers, site visitors, your email list — to target or to exclude. Excluding buyers is how a prospecting campaign stops paying to reach people who already bought."
      >
        <DrawerField value={customAudiencesSummary(adSet)} disabled={!isEditable} onOpen={onEditCustomAudiences} />
      </SettingField>
    </SettingsSection>
  );
}
