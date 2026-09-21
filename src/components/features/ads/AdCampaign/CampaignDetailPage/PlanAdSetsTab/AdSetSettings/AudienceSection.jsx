"use client";

import {
  SettingsSection, SettingField, InlineToggle, DrawerField, SelectDrawer,
} from "@/components/features/ads/AdCampaign/CampaignDetailPage/SettingsKit";
import {
  minimumAgeSummary, regionSummary, interestsSummary, languagesSummary,
} from "@/lib/ads/plan/adSetSummaries";
import { customAudiencesSummary } from "@/lib/ads/plan/customAudienceOptions";
import { ADVANTAGE_MIN_AGE_CEILING } from "@/lib/ads/plan/adSetEditTransforms";

const AGES = Array.from({ length: 48 }, (_, i) => i + 18);
const ageOptions = (max = false) => AGES.map((a) => ({
  value: String(a),
  label: max && a >= 65 ? "65+" : String(a),
}));

// Advantage+ takes a minimum and no higher than 25 — Meta's own ceiling on the
// one age control it promises to respect. 18 is its floor, so it IS "no minimum".
const MIN_AGE_OPTIONS = [
  { value: "18", label: "No minimum", description: "Meta's own floor. Delivery is not held back by age." },
  ...AGES.filter((a) => a > 18 && a <= ADVANTAGE_MIN_AGE_CEILING).map((a) => ({
    value: String(a),
    label: `${a} and over`,
    description: a === 21 ? "For anything the law says is 21+ — alcohol, nicotine, gambling." : undefined,
  })),
];

/**
 * Meta's "Audience", and only the half of it that bites.
 *
 * ⚠️ THE SAME FIELD MEANS TWO DIFFERENT THINGS IN THE TWO MODES, so the page
 * shows two different forms. With Advantage+ on, Meta respects the location, the
 * language, a minimum age up to 25, and exclusions — everything else is a
 * SUGGESTION it delivers past, which is why the age range collapses to a
 * minimum: a maximum stored there would be a preference nobody can rely on. With
 * Advantage+ off, the interests stop being suggestions and become the ceiling on
 * who can be reached, so they take Meta's own name for that: detailed targeting.
 *
 * Calling a hard ceiling a "suggestion" was the version of this page that could
 * cost someone their delivery without a single thing on screen looking wrong.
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
        info="Meta finds buyers from your pixel history and your creative, treating your interests and lists as a starting point it can deliver past. It still respects the location, the language, a minimum age and your exclusions. Turn it off and everything you pick becomes a hard ceiling on who can be reached."
      >
        <InlineToggle
          id="adset-advantage"
          label={advantage ? "On" : "Off"}
          checked={advantage}
          disabled={!isEditable}
          onChange={(on) => onSaveAudience(on
            ? { advantage: true, ageMin: t.age_min }
            : { advantage: false, ageMin: t.age_min ?? 18, ageMax: t.age_max ?? 65, genders: t.genders })}
        />
      </SettingField>

      <SettingField
        label="Locations"
        needed={needsRegion}
        info="Where the people seeing this ad are. A radius around an address is for businesses people travel to; states or a country are for anyone you can ship to or serve remotely. Respected in both modes."
      >
        <DrawerField value={regionSummary(adSet)} disabled={!isEditable} onOpen={onEditRegion} />
      </SettingField>

      <>
        {advantage ? (
          <SettingField
            label="Minimum age"
            info={`The only age control Advantage+ respects, and Meta caps it at ${ADVANTAGE_MIN_AGE_CEILING}. Set it where the law makes you; leaving it off is usually right, since Blot picks the buyer through the creative rather than by narrowing delivery.`}
          >
            <SelectDrawer
              title="Minimum age"
              description={`The youngest person Meta may show this ad to. Advantage+ honours a minimum up to ${ADVANTAGE_MIN_AGE_CEILING} and treats any maximum as a suggestion, so there is no maximum to set here.`}
              value={String(Math.min(ADVANTAGE_MIN_AGE_CEILING, t.age_min ?? 18))}
              options={MIN_AGE_OPTIONS}
              disabled={!isEditable}
              display={minimumAgeSummary(adSet)}
              onChange={(value) => onSaveAudience({ advantage: true, ageMin: Number(value) })}
            />
          </SettingField>
        ) : (
          <SettingField
            label="Age"
            info="With Advantage+ off, both ends are hard: Meta shows the ad to nobody outside this range, whoever is converting."
          >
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
          </SettingField>
        )}

        <SettingField
          label="Languages"
          info="Only shows the ad to people whose Facebook or Instagram is set to these languages. Respected in both modes, so leave it empty unless your copy only works in one."
        >
          <DrawerField value={languagesSummary(adSet)} disabled={!isEditable} onOpen={onEditLanguages} />
        </SettingField>
      </>

      <SettingField
        label={advantage ? "Audience suggestions" : "Detailed targeting"}
        info={advantage
          ? "Interests and behaviours as a starting point for Meta. It delivers past these once it learns who converts, so they shape the first few days rather than the whole run."
          : "Interests and behaviours as a hard limit. With Advantage+ off Meta shows the ad to nobody outside them, so each one you add is a smaller pool to find buyers in."}
      >
        <DrawerField value={interestsSummary(adSet)} disabled={!isEditable} onOpen={onEditInterests} />
      </SettingField>

      <SettingField
        label="Custom audiences"
        info={advantage
          ? "Lists you already own. Ones you target are a suggestion Meta can deliver past; ones you EXCLUDE are always respected, which is how a prospecting campaign stops paying to reach people who already bought."
          : "Lists you already own — past buyers, site visitors, your email list — to target or to exclude. With Advantage+ off, targeting a list means nobody outside it sees the ad."}
      >
        <DrawerField value={customAudiencesSummary(adSet)} disabled={!isEditable} onOpen={onEditCustomAudiences} />
      </SettingField>
    </SettingsSection>
  );
}
