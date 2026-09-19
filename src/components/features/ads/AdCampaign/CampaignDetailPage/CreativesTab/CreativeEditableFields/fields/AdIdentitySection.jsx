"use client";

import {
  SettingsSection, SettingField, SelectDrawer, ReadOnlyValue,
} from "@/components/features/ads/AdCampaign/CampaignDetailPage/SettingsKit";
import { useMetaPages } from "@/hooks/meta/useMetaPages";
import { usePlanUpdate } from "@/hooks/plan/usePlanUpdate";
import { buildIdentityUpdate } from "@/lib/ads/plan/planEditTransforms";
import { getPlanAdAccountId, getPlanInstagramMode } from "@/lib/ads/plan/planAccessors";

/**
 * Who this ad posts as. Meta's own first block on the ad, in Meta's own order:
 * Facebook Page, then Instagram, then Threads.
 *
 * ⚠️ IT LIVES ON THE AD BECAUSE THAT IS WHERE META PUTS IT. An owner arriving
 * from Ads Manager opens an ad and looks here; a copy on the campaign page,
 * where Meta has no such field, is a screen they have to learn. The campaign's
 * "Applies to every ad" section held it and is gone.
 *
 * ⚠️ BUT BLOT HOLDS ONE IDENTITY PER CAMPAIGN, so editing here moves every ad in
 * the campaign, and the field says so rather than leaving the owner to discover
 * it. Meta allows an identity per ad; running two Pages inside one campaign is
 * an agency's move, and it would drag lead forms (Page-owned), the Instagram
 * account and the pre-launch checks per-ad behind it.
 */

/** The pinned Page's name, else the account's own, else a neutral label while it loads. */
export function formatIdentity(planData, connectedPageName) {
  return planData?.identity?.page_name || connectedPageName || "Your connected Page";
}

export default function AdIdentitySection({ plan = null, planId = null, planData, isEditable = true }) {
  const pinnedPageId = planData?.identity?.page_id || null;
  // Scoped to the campaign's own ad account: these are the Pages that account
  // may advertise, which is the list Meta would offer.
  const { pages, connectedPageId, connectedPageName, instagram, isLoading } = useMetaPages({
    pageId: pinnedPageId,
    adAccountId: getPlanAdAccountId(planData),
  });
  const savePlan = usePlanUpdate({ plan: plan || { id: planId, plan_data: planData } });

  // The account's own Page is what the launch falls back to, so it reads as the
  // current value rather than as nothing chosen.
  const value = pinnedPageId || connectedPageId || "";
  const options = pages.map((p) => ({
    value: p.id,
    label: p.name,
    description: p.id === connectedPageId ? "Your connected Page" : undefined,
  }));

  const igMode = getPlanInstagramMode(planData);
  const igName = instagram ? (instagram.username ? `@${instagram.username}` : `Account ${instagram.id}`) : null;
  // No linked account means there is no choice to offer: Instagram runs under
  // the Page either way.
  const runsAsPage = igMode === "page" || !igName;

  // A Page change resets the Instagram choice by writing it fresh — the account
  // linked to the new Page is a different account, so the old pick is not a
  // preference to carry over. See buildIdentityUpdate.
  const savePage = (pageId) => {
    const picked = pages.find((p) => p.id === pageId) || null;
    return savePlan(buildIdentityUpdate(planData, { pageId, pageName: picked?.name || null }));
  };

  const saveInstagram = (mode) => savePlan(buildIdentityUpdate(planData, {
    pageId: value,
    pageName: formatIdentity(planData, connectedPageName),
    instagram: mode,
  }));

  return (
    <SettingsSection title="Identity">
      <SettingField
        label="Facebook Page"
        info="The Page this ad posts as: its name and picture on the ad, and where the comments, likes and follows land. Blot runs one identity per campaign, so this is every ad in it."
      >
        <SelectDrawer
          title="Facebook Page"
          description="The Page your ads post as. This is every ad in this campaign, not only this one, and only Pages this campaign's ad account can advertise are listed."
          value={value}
          options={options}
          display={isLoading ? "Loading your Pages…" : formatIdentity(planData, connectedPageName)}
          disabled={!isEditable || isLoading || options.length === 0}
          onChange={savePage}
        />
      </SettingField>

      {/* ⚠️ NAMED, NOT DESCRIBED. Blot stores a Page, never an Instagram account:
          Meta runs the ad from whichever account is linked to that Page. Saying
          "the account linked to this Page" leaves the owner to go and check
          which one that is, which is the work this row exists to save. */}
      <SettingField
        label="Instagram profile"
        info={igName
          ? "Which account Instagram placements post as. The Page's own account carries its followers and comments; running as the Page instead shows the Page's name and picture, and is not a tappable profile."
          : "No Instagram account is linked to this Page. Instagram placements still run, under the Page's own name and picture, and they are not a tappable profile."}
      >
        {igName ? (
          <SelectDrawer
            title="Instagram profile"
            description="Which account your ads post as on Instagram. Only accounts linked to the Page above can be used, which is the same rule Meta applies."
            value={runsAsPage ? "page" : "account"}
            options={[
              { value: "account", label: igName, description: "Linked to the Page above. Carries its followers, comments and profile." },
              { value: "page", label: "Use the Facebook Page", description: "Instagram placements show the Page's name and picture instead. Not a tappable profile." },
            ]}
            disabled={!isEditable || isLoading}
            onChange={saveInstagram}
          />
        ) : (
          <ReadOnlyValue>Uses the Page</ReadOnlyValue>
        )}
      </SettingField>

      {/* Meta lists Threads here and lets it fall back to the Instagram account
          or the Page. Blot sets no Threads profile, so the fallback is what
          runs — shown rather than left off, because a buyer checking this
          against Ads Manager would otherwise find a row missing. */}
      <SettingField
        label="Threads profile"
        info="Threads is one of the placements Meta can deliver to. With no Threads profile of its own, the ad runs there under the Instagram profile above."
      >
        <ReadOnlyValue>{runsAsPage ? "Uses the Page" : `Uses ${igName}`}</ReadOnlyValue>
      </SettingField>
    </SettingsSection>
  );
}
