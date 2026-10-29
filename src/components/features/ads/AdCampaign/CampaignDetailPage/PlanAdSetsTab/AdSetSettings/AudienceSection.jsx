"use client";

import {
  SettingsSection, SettingField, InlineToggle, DrawerField, SelectDrawer, MoreOptionsSection,
} from "@/components/features/ads/AdCampaign/CampaignDetailPage/SettingsKit";
import {
  minimumAgeSummary, regionSummary, interestsSummary, languagesSummary,
} from "@/lib/ads/plan/adSetSummaries";
import {
  customAudiencesTargetedSummary, customAudiencesExcludedSummary,
} from "@/lib/ads/plan/customAudienceOptions";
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
  adSet, isEditable, locks = null, needsRegion = false,
  onSaveAudience, onEditRegion, onEditInterests, onEditCustomAudiences,
  onEditExcludedAudiences, onEditLanguages,
}) {
  // ⚠️ EVERY FIELD IN THIS SECTION STAYS EDITABLE ON A LIVE AD SET, AND EVERY ONE OF THEM
  // RESTARTS LEARNING. Meta calls a targeting change a significant edit. Nothing here is
  // locked by default, so `locks` is usually empty and the cost is said at the save (see
  // RelearnWarning), not by greying the field out.
  const lock = (key) => locks?.[key] || null;
  const t = adSet?.targeting || {};
  const advantage = t.advantage_audience !== false;

  /**
   * ⚠️ THE DISCLOSURE OPENS WHEN SOMETHING BEHIND IT IS ACTUALLY SET. Hiding a live age
   * restriction, a language filter or an exclusion list is worse than not hiding anything:
   * the owner reads the section, sees nothing unusual, and the ad set is quietly narrower
   * than the page appears to say. Defaults stay tucked; a real setting shows itself.
   */
  const hasNarrowing = Boolean(
    (t.age_min ?? 18) > 18
    || (t.age_max != null && t.age_max < 65)
    || (Array.isArray(t.locales) && t.locales.length)
    || (Array.isArray(t.excluded_custom_audiences) && t.excluded_custom_audiences.length),
  );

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
        lock={lock("advantage_audience")}
        info={advantage
          ? "Meta chooses who sees the ad, learning from who has bought from you before and from the ad itself. What you pick below is only a hint it can go beyond, apart from location, language, minimum age and your exclusions, which it always obeys."
          : "Everything you pick below is a strict limit, and nobody outside it sees the ad even if Meta thinks they would buy. Turn it on to let Meta look past your interests and lists."}
      >
        <InlineToggle
          id="adset-advantage"
          label={advantage ? "On" : "Off"}
          checked={advantage}
          disabled={!isEditable || !!lock("advantage_audience")}
          onChange={(on) => onSaveAudience(on
            ? { advantage: true, ageMin: t.age_min }
            : { advantage: false, ageMin: t.age_min ?? 18, ageMax: t.age_max ?? 65, genders: t.genders })}
        />
      </SettingField>

      <SettingField
        label="Locations"
        needed={needsRegion}
        lock={lock("locations")}
        info="Where the people who see this ad live. Use a radius around your address if customers come to you, or whole states and countries if you can serve them anywhere."
      >
        <DrawerField value={regionSummary(adSet)} disabled={!isEditable || !!lock("locations")} onOpen={onEditRegion} />
      </SettingField>

      <SettingField
        label={advantage ? "Audience suggestions" : "Detailed targeting"}
        lock={lock("interests")}
        info={advantage
          ? "A hint about who to start with. Once Meta sees who actually buys, it shows the ad to people outside these too, so they mostly shape the first few days."
          : "A strict limit on who can see the ad. Meta shows it to nobody outside these, so a narrow set leaves it fewer people to find buyers among."}
      >
        <DrawerField value={interestsSummary(adSet)} disabled={!isEditable || !!lock("interests")} onOpen={onEditInterests} />
      </SettingField>

      <SettingField
        label="Custom audiences"
        lock={lock("custom_audiences")}
        info={advantage
          ? "Lists of people you already have, like past buyers or your email list. Targeting one is only a hint Meta can go beyond — to keep people OUT for certain, exclude them instead."
          : "Lists of people you already have, like past buyers or your email list. Target one and nobody outside it sees the ad."}
      >
        <DrawerField value={customAudiencesTargetedSummary(adSet)} disabled={!isEditable || !!lock("custom_audiences")} onOpen={onEditCustomAudiences} />
      </SettingField>

      {/* ⚠️ AGE, LANGUAGE AND EXCLUSIONS ARE REAL SETTINGS THAT ALMOST NOBODY SHOULD TOUCH,
          WHICH IS EXACTLY WHAT A DISCLOSURE IS FOR. Under Advantage+ the age field is a
          minimum Meta honours up to 25 and a language filter mostly just shrinks reach —
          both are right at their defaults for nearly every campaign here, and both were
          sitting between Location and the targeting that actually decides delivery. The
          exclusions join them because they are the same kind of thing: set once, revisited
          rarely, and worth finding on purpose rather than reading past six times a week. */}
      <MoreOptionsSection compact label="More audience options" defaultOpen={hasNarrowing}>
        {advantage ? (
          <SettingField
            label="Minimum age"
            lock={lock("age")}
            info={`The youngest person Meta will show this ad to. It is the only age setting Advantage+ obeys, and Meta will not let you set it above ${ADVANTAGE_MIN_AGE_CEILING}. Set it if your product is age restricted, otherwise leave it alone.`}
          >
            <SelectDrawer
              title="Minimum age"
              description={`The youngest person Meta may show this ad to. Advantage+ honours a minimum up to ${ADVANTAGE_MIN_AGE_CEILING} and treats any maximum as a suggestion, so there is no maximum to set here.`}
              value={String(Math.min(ADVANTAGE_MIN_AGE_CEILING, t.age_min ?? 18))}
              options={MIN_AGE_OPTIONS}
              disabled={!isEditable || !!lock("age")}
              display={minimumAgeSummary(adSet)}
              onChange={(value) => onSaveAudience({ advantage: true, ageMin: Number(value) })}
            />
          </SettingField>
        ) : (
          <SettingField
            label="Age"
            lock={lock("age")}
            info="The ages Meta will show this ad to. With Advantage+ off, nobody younger or older sees it, even if they would have bought."
          >
            <div className="flex items-center gap-2">
              <SelectDrawer
                title="Minimum age"
                description="The youngest person Meta may show this ad to."
                value={String(t.age_min ?? 18)}
                options={ageOptions()}
                disabled={!isEditable || !!lock("age")}
                onChange={saveAge("min")}
              />
              <span className="shrink-0 text-[12.5px] text-slate">to</span>
              <SelectDrawer
                title="Maximum age"
                description="The oldest person Meta may show this ad to."
                value={String(t.age_max ?? 65)}
                options={ageOptions(true)}
                disabled={!isEditable || !!lock("age")}
                onChange={saveAge("max")}
              />
            </div>
          </SettingField>
        )}

        <SettingField
          label="Languages"
          lock={lock("languages")}
          info="Only shows the ad to people who have set their Facebook or Instagram to these languages. Leave it empty unless your ad only makes sense in one."
        >
          <DrawerField value={languagesSummary(adSet)} disabled={!isEditable || !!lock("languages")} onOpen={onEditLanguages} />
        </SettingField>

        {/* ⚠️ ITS OWN ROW, BECAUSE AN EXCLUSION IS THE ONE AUDIENCE RULE META ALWAYS OBEYS.
            It shared a row with the targeted lists, which meant the reliable half and the
            suggestible half read as one setting — and the exclusion is the half an owner has
            to keep current, since the customer list it suppresses grows every week. */}
        <SettingField
          label="Excluded audiences"
          lock={lock("custom_audiences")}
          info="People who must never see this ad, whatever Meta thinks. Meta obeys an exclusion even under Advantage+, so this is where past buyers and current customers go to stop cold budget being spent on them. Keep it current as your lists grow."
        >
          <DrawerField
            value={customAudiencesExcludedSummary(adSet)}
            disabled={!isEditable || !!lock("custom_audiences")}
            onOpen={onEditExcludedAudiences}
          />
        </SettingField>
      </MoreOptionsSection>
    </SettingsSection>
  );
}
