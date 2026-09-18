"use client";

import {
  SettingsSection, SettingField, DrawerField,
} from "@/components/features/ads/AdCampaign/CampaignDetailPage/SettingsKit";
import { formatIdentity } from "@/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/PlanContext/editors/IdentityEditor";

/**
 * The setting Meta keeps on the ad, which Blot sets once for the whole campaign
 * and writes to every ad.
 *
 * ⚠️ ONLY IDENTITY IS LEFT HERE, AND THAT IS THE POINT. URL parameters
 * (`url_tags`) and Optimize text per person (`creative_features_spec.
 * text_optimizations`) are both AD CREATIVE fields on Meta whose value differs
 * per ad, so they moved to the ad, where what an ad will actually send can be
 * shown. Identity stays because Blot genuinely holds ONE Page for the campaign
 * and writes it to every ad — there is nothing per-ad to show.
 */
export default function EveryAdSection({ planData, connectedPageName, isEditable, onEditIdentity }) {
  return (
    <SettingsSection title="Applies to every ad">
      <SettingField
        label="Identity"
        info="The Facebook Page every ad in this campaign posts as. Instagram runs from whichever account is linked to that Page. Meta stores this on the ad, but Blot holds one for the campaign and writes it to all of them."
      >
        <DrawerField
          value={formatIdentity(planData, connectedPageName)}
          disabled={!isEditable}
          onOpen={onEditIdentity}
        />
      </SettingField>
    </SettingsSection>
  );
}
