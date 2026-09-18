"use client";

import {
  SettingsSection, SettingField, SelectDrawer, ReadOnlyValue,
} from "@/components/features/ads/AdCampaign/CampaignDetailPage/SettingsKit";

const SAC_OPTIONS = [
  { value: "HOUSING", label: "Housing", description: "Property listings, rentals, mortgages or home insurance." },
  { value: "EMPLOYMENT", label: "Employment", description: "Jobs, internships, certifications or recruiting." },
  { value: "CREDIT", label: "Credit", description: "Credit cards, loans or financing offers." },
  { value: "ISSUES_ELECTIONS_POLITICS", label: "Social issues, elections or politics", description: "Anything advocating on a political or social issue." },
];

const OBJECTIVES = [
  { value: "OUTCOME_SALES", label: "Sales", description: "Find people likely to buy. Needs a pixel, and it is the only objective that can optimize for a purchase." },
  { value: "OUTCOME_LEADS", label: "Leads", description: "Collect contact details, on your site or in a form inside Facebook." },
  { value: "OUTCOME_TRAFFIC", label: "Traffic", description: "Buy clicks to a page. Cheaper per click, and it never optimizes for what happens after." },
  { value: "OUTCOME_ENGAGEMENT", label: "Engagement", description: "Messages, video views or post interaction rather than a sale." },
  { value: "OUTCOME_AWARENESS", label: "Awareness", description: "Reach as many people as the budget allows. Measured in impressions, not results." },
  { value: "OUTCOME_APP_PROMOTION", label: "App promotion", description: "Installs and in-app actions for a mobile app." },
];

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
  objective, specialAdCategories, abTest, needsObjective = false, isEditable,
  onSaveObjective, onSaveSpecialAdCategories,
}) {
  return (
    <SettingsSection title="Campaign details">
      <SettingField
        label="Buying type"
        info="Blot buys at auction, where you compete for each impression and pay what it clears at. Reservation is booked ahead at a fixed price and is priced differently."
      >
        <ReadOnlyValue>Auction</ReadOnlyValue>
      </SettingField>

      <SettingField
        label="Campaign objective"
        needed={needsObjective}
        info="What Meta optimizes the whole campaign for. Changing it re-derives each ad set's conversion event to match, because Meta only allows certain events under each objective."
      >
        <SelectDrawer
          title="Campaign objective"
          description="Meta optimizes delivery for this outcome. It decides which conversion events the ad sets below are even allowed to use, so changing it re-derives them."
          value={objective || ""}
          options={OBJECTIVES}
          disabled={!isEditable}
          onChange={onSaveObjective}
        />
      </SettingField>

      {abTest && (
        <SettingField
          label="A/B test"
          info={`Splitting traffic compares two versions cleanly, but each half needs enough budget to reach a readable result on its own. ${abTest.reason}`}
        >
          <ReadOnlyValue>{abTest.recommend ? "Worth running" : "Not worth running here"}</ReadOnlyValue>
        </SettingField>
      )}

      <SettingField
        label="Special ad categories"
        info="Meta requires advertisers to declare these, and limits age, gender and location targeting on every ad set in the campaign when one applies. Blot proposes from your industry, but the declaration is yours to make."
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
