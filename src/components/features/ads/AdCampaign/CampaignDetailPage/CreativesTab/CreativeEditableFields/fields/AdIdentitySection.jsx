"use client";

import { SettingsSection, SettingField, ReadOnlyValue } from "@/components/features/ads/AdCampaign/CampaignDetailPage/SettingsKit";
import { formatIdentity } from "@/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/PlanContext/editors/IdentityEditor";
import { useMetaPages } from "@/hooks/meta/useMetaPages";
import { getPlanAdAccountId } from "@/lib/ads/plan/planAccessors";

/**
 * Who this ad posts as. Meta's own first block on the ad, and it was missing
 * here entirely — an owner could approve an ad and spend money on it without
 * ever seeing which Page it would appear from.
 *
 * ⚠️ THE INSTAGRAM ACCOUNT IS NAMED, NOT DESCRIBED. Blot stores a Page, never an
 * IG account: Meta runs the ad from whichever account is linked to that Page,
 * and the push resolves it live. So the @username is read off the SAME Page node
 * the push reads (fetchPageInstagram), for the plan's pinned Page. Telling an
 * owner "the account linked to this Page" leaves them to go and check which one
 * that is, which is the work the page exists to save.
 *
 * ⚠️ READ-ONLY. Blot holds one identity per campaign and writes it to every ad,
 * so an edit box here would silently change every other ad too.
 */
export default function AdIdentitySection({ planData }) {
  const pinnedPageId = planData?.identity?.page_id || null;
  // Scoped to the campaign's own ad account, so the Page named here is the one
  // that account will actually post as.
  const { connectedPageName, instagram } = useMetaPages({
    pageId: pinnedPageId,
    adAccountId: getPlanAdAccountId(planData),
  });

  return (
    <SettingsSection title="Identity">
      <SettingField
        label="Facebook Page"
        info="The Page this ad posts as. Blot holds one identity for the whole campaign and writes it to every ad, so it is changed on the campaign rather than here."
      >
        <ReadOnlyValue>{formatIdentity(planData, connectedPageName)}</ReadOnlyValue>
      </SettingField>

      <SettingField
        label="Instagram account"
        info={instagram
          ? "Meta runs Instagram placements from whichever account is linked to the Page above, so changing the Page changes this too. Blot reads it live rather than storing it."
          : "No Instagram account is linked to this Page, so Instagram placements run under the Page's own name."}
      >
        <ReadOnlyValue>
          {instagram ? (instagram.username ? `@${instagram.username}` : `Account ${instagram.id}`) : "Uses the Page"}
        </ReadOnlyValue>
      </SettingField>
    </SettingsSection>
  );
}
