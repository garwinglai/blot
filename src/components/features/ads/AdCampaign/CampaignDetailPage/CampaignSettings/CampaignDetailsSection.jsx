"use client";

import {
  SettingsSection, SettingField, SelectDrawer, ReadOnlyValue,
} from "@/components/features/ads/AdCampaign/CampaignDetailPage/SettingsKit";
import { OBJECTIVE_OPTIONS } from "@/lib/ads/plan/objectiveOptions";
import { objectiveLabel } from "@/lib/ads/plan/naming";

/**
 * Meta's two ways of selling impressions.
 *
 * ⚠️ RESERVATION IS SHOWN AND DISABLED, WHICH IS THE POINT. It is a real Meta buying type, a
 * buyer who has seen it in Ads Manager will look for it, and a row reading "Auction" with no
 * way to find out what else exists tells them Blot either does not know about the other one
 * or is hiding it. Disabled, with the reason, answers the question in the place they asked
 * it — and the reason is real: Reservation books a fixed number of impressions up front at a
 * fixed price, which needs a booked prediction, a frozen audience and a committed spend
 * Blot's owners are not buying at.
 */
const BUYING_TYPES = [
  {
    value: "AUCTION",
    label: "Auction",
    description: "You bid for each chance to show the ad and pay about what the next highest bidder offered. What you pay moves with demand, and you can change the budget, the audience and the ads whenever you like.",
  },
  {
    value: "RESERVED",
    label: "Reservation",
    disabled: true,
    description: "Books a set number of views ahead of time at a fixed price. The audience, the dates and the spend are locked at booking, it only runs on the awareness and engagement objectives, and Meta does not offer it for credit, employment or housing ads. Blot does not buy this way.",
  },
];

const SAC_OPTIONS = [
  { value: "HOUSING", label: "Housing", description: "Property listings, rentals, mortgages or home insurance." },
  { value: "EMPLOYMENT", label: "Employment", description: "Jobs, internships, certifications or recruiting." },
  { value: "FINANCIAL_PRODUCTS_SERVICES", label: "Financial products and services", description: "Credit, loans, financing, insurance, banking or investments." },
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
/**
 * `locks` is the live campaign's answer to "which of these can still change", keyed by
 * CAMPAIGN_FIELDS (lib/ads/meta/liveEditability). A draft passes none, because nothing is
 * fixed before launch, and every field behaves exactly as it always did.
 */
export default function CampaignDetailsSection({
  adAccountName, adAccountId, objective, specialAdCategories, abTest,
  needsObjective = false, isEditable, locks = null, onSaveObjective, onSaveSpecialAdCategories,
}) {
  const lock = (key) => locks?.[key] || null;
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

      {/* ⚠️ A DRAWER OVER A READ-ONLY ROW EVEN THOUGH ONLY ONE OPTION IS PICKABLE. The row
          used to state "Auction" and put the whole explanation of Reservation in the "i",
          which is the one place someone comparing Blot against Ads Manager does not look.
          The list is where a choice is made, so the list is where the alternative belongs —
          greyed, with what it would cost them. */}
      <SettingField
        label="Buying type"
        lock={lock("buying_type")}
        info="How Meta sells you the impressions. Blot buys at auction, bidding for each chance to show an ad. It is fixed when the campaign is created, and every ad set in it has to match."
      >
        <SelectDrawer
          title="Buying type"
          description="How Meta sells you the impressions. This is fixed when the campaign is created and cannot be changed afterwards."
          value="AUCTION"
          options={BUYING_TYPES}
          disabled={!isEditable || !!lock("buying_type")}
          /* Auction is already the value and Reservation is disabled, so nothing here can
             change it. The drawer exists to be READ. */
          onChange={() => {}}
        />
      </SettingField>

      <SettingField
        label="Campaign objective"
        needed={needsObjective}
        lock={lock("objective")}
        info="The result Meta tries to get you more of across the whole campaign. Changing it also changes each ad set's conversion event, because Meta only allows certain events under each objective."
      >
        <SelectDrawer
          title="Campaign objective"
          description="Meta optimizes delivery for this outcome. It decides which conversion events the ad sets below are even allowed to use, so changing it re-derives them."
          value={objective || ""}
          options={objectivesFor(objective)}
          disabled={!isEditable || !!lock("objective")}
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
        lock={lock("special_ad_categories")}
        info="Meta makes you declare ads about credit, jobs, housing, social issues or politics. Declaring one limits which ages, genders and locations you can target on every ad set. Blot suggests one from your industry, but the declaration is yours to make."
      >
        <SelectDrawer
          title="Special ad categories"
          description="Declare every category that applies — a campaign can be in more than one, and most are in none. Meta then limits age, gender and location targeting on every ad set below. Getting this wrong risks the ad account, not just the campaign."
          values={specialAdCategories || []}
          options={SAC_OPTIONS}
          disabled={!isEditable || !!lock("special_ad_categories")}
          multiple
          onChange={onSaveSpecialAdCategories}
        />
      </SettingField>
    </SettingsSection>
  );
}
