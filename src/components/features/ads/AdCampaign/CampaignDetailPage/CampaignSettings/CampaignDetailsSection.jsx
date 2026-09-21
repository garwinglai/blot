"use client";

import {
  SettingsSection, SettingField, SelectDrawer, ReadOnlyValue,
} from "@/components/features/ads/AdCampaign/CampaignDetailPage/SettingsKit";
import { OBJECTIVE_OPTIONS } from "@/lib/ads/plan/objectiveOptions";
import { objectiveLabel } from "@/lib/ads/plan/naming";

const SAC_OPTIONS = [
  { value: "HOUSING", label: "Housing", description: "Property listings, rentals, mortgages or home insurance." },
  { value: "EMPLOYMENT", label: "Employment", description: "Jobs, internships, certifications or recruiting." },
  { value: "CREDIT", label: "Credit", description: "Credit cards, loans or financing offers." },
  { value: "ISSUES_ELECTIONS_POLITICS", label: "Social issues, elections or politics", description: "Anything advocating on a political or social issue." },
];

/**
 * ⚠️ THE OBJECTIVES COME FROM objectiveOptions, NOT FROM A LIST HELD HERE. This
 * page had its own copy, one entry longer: it offered App promotion, which
 * guardrails/supportedObjectives refuses at push — so a campaign could be built
 * here that could never launch. It also read as a different set of choices from
 * the one every other surface offers, on a page whose whole job is to look the
 * same whoever built the campaign.
 */
const OBJECTIVES = OBJECTIVE_OPTIONS.map((o) => ({
  value: o.key,
  label: o.label,
  description: o.body,
}));

/**
 * A plan can already hold an objective this list no longer offers — an imported
 * Meta app campaign, or a plan built before one was dropped. Shown as a disabled
 * row rather than left out, so the field reads the objective the campaign
 * actually has instead of falling back to "Not set" over a campaign that has one.
 */
function objectivesFor(objective) {
  if (!objective || OBJECTIVES.some((o) => o.value === objective)) return OBJECTIVES;
  return [
    ...OBJECTIVES,
    {
      value: objective,
      label: objectiveLabel(objective),
      description: "This campaign already runs on this objective. Blot cannot launch a new one with it.",
      disabled: true,
    },
  ];
}

/**
 * Meta's "Campaign details": buying type, objective, and the special ad category
 * declaration. Every field here is one Meta stores on the campaign object.
 *
 * ⚠️ THE PRODUCT IS NOT A CAMPAIGN SETTING AND IS NOT HERE. Its price, margin
 * and order size are economics, not fields written to Meta — they belong to the
 * plan's reasoning, which reads on the Plan page. They stay editable through
 * chat (see applyPlanEdit), where changing them re-derives the targets that
 * depend on them instead of leaving a stale number behind.
 */
export default function CampaignDetailsSection({
  adAccountName, adAccountId, objective, specialAdCategories, abTest,
  needsObjective = false, isEditable, onSaveObjective, onSaveSpecialAdCategories,
}) {
  return (
    <SettingsSection title="Campaign details">
      {/* ⚠️ FIRST, AND READ-ONLY. The ad account decides which Pages this
          campaign may post as, which pixels it can use and what currency it is
          billed in, so it is the thing every field under it depends on — and it
          was the one setting the page never showed. An owner running more than
          one account had no way to tell, on this page, which company was about
          to be charged. Moving a built campaign between accounts would strand
          its pixel, audiences and budget currency on the old one, so it is not
          offered here: a campaign is created on an account and stays there. */}
      <SettingField
        label="Ad account"
        info="The Meta account that pays for this campaign. It also decides which Facebook Pages and pixels you can pick from, and it cannot be changed once the campaign exists."
      >
        <ReadOnlyValue>{adAccountName || adAccountId || "Your connected account"}</ReadOnlyValue>
      </SettingField>

      <SettingField
        label="Buying type"
        info="Blot buys at auction. Advertisers bid for each chance to show an ad, and the winner pays about what the next highest bidder offered. The alternative, Reservation, books a set number of views ahead of time at a fixed price."
      >
        <ReadOnlyValue>Auction</ReadOnlyValue>
      </SettingField>

      <SettingField
        label="Campaign objective"
        needed={needsObjective}
        info="The result Meta tries to get you more of across the whole campaign. Changing it also changes each ad set's conversion event, because Meta only allows certain events under each objective."
      >
        <SelectDrawer
          title="Campaign objective"
          description="Meta optimizes delivery for this outcome. It decides which conversion events the ad sets below are even allowed to use, so changing it re-derives them."
          value={objective || ""}
          options={objectivesFor(objective)}
          disabled={!isEditable}
          onChange={onSaveObjective}
        />
      </SettingField>

      {abTest && (
        <SettingField
          label="A/B test"
          info={`Splitting your traffic between two versions shows which one works, but each half gets half the budget and needs enough results to judge on its own. ${abTest.reason}`}
        >
          <ReadOnlyValue>{abTest.recommend ? "Worth running" : "Not worth running here"}</ReadOnlyValue>
        </SettingField>
      )}

      <SettingField
        label="Special ad categories"
        info="Meta makes you declare ads about credit, jobs, housing, social issues or politics. Declaring one limits which ages, genders and locations you can target on every ad set. Blot suggests one from your industry, but the declaration is yours to make."
      >
        <SelectDrawer
          title="Special ad categories"
          description="Declare any that apply to this campaign. Meta then limits age, gender and location targeting on every ad set below. Getting this wrong risks the ad account, not just the campaign."
          values={specialAdCategories || []}
          options={SAC_OPTIONS}
          disabled={!isEditable}
          multiple
          onChange={onSaveSpecialAdCategories}
        />
      </SettingField>
    </SettingsSection>
  );
}
