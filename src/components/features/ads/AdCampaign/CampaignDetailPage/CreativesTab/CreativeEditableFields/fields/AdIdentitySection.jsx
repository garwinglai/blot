"use client";

import {
  SettingsSection, SettingField, SelectDrawer, ReadOnlyValue,
} from "@/components/features/ads/AdCampaign/CampaignDetailPage/SettingsKit";
import { useMetaPages } from "@/hooks/meta/useMetaPages";
import { usePlanUpdate } from "@/hooks/plan/usePlanUpdate";
import { useFieldLock } from "../adFormSource";
import { AD_FIELDS } from "@/lib/ads/meta/liveEditability";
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

export default function AdIdentitySection({ plan = null, planId = null, planData, isEditable: editable = true }) {
  // A live ad (Setup tab) reads these but cannot change them. See adFormSource.
  const lock = useFieldLock(AD_FIELDS.IDENTITY);
  const isEditable = editable && !lock;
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

  /**
   * ⚠️ "STILL LOADING" IS NOT "THERE ISN'T ONE", AND CONFLATING THEM TOOK THE
   * CHOICE AWAY. The Pages request is keyed by the pinned Page, so choosing one
   * changes the key and `instagram` is undefined until the new request lands.
   * Treating that gap as "no linked account" swapped the picker for a read-only
   * "Uses the Page" — right when the owner was trying to switch back to their
   * account, which is exactly what they could not then do.
   *
   * So the picker stays mounted while we don't know, disabled, and only the
   * settled answer can collapse it.
   */
  const knowInstagram = !isLoading;
  const hasLinkedAccount = Boolean(igName);
  // What actually runs: the stored choice, or the Page when there is nothing to
  // run as. Only used for the rows that report, never for the picker's value —
  // the picker shows the stored choice, which is the thing it edits.
  const runsAsPage = igMode === "page" || (knowInstagram && !hasLinkedAccount);

  // Never the display placeholder: formatIdentity falls back to "Your connected
  // Page", which is a label, not a name, and persisting it would put it on the
  // plan for good.
  const currentPageName = planData?.identity?.page_name
    || pages.find((p) => p.id === value)?.name
    || connectedPageName
    || null;

  // A Page change resets the Instagram choice by writing it fresh — the account
  // linked to the new Page is a different account, so the old pick is not a
  // preference to carry over. See buildIdentityUpdate.
  const savePage = (pageId) => {
    const picked = pages.find((p) => p.id === pageId) || null;
    return savePlan(buildIdentityUpdate(planData, { pageId, pageName: picked?.name || null }));
  };

  /**
   * ⚠️ NEVER WITHOUT A PAGE. buildIdentityUpdate clears the whole identity when
   * it gets no page id, so an owner whose account has no Page resolved yet would
   * have had every Instagram pick silently wipe the identity instead of setting
   * it — the switch would simply do nothing, every time. The Instagram choice
   * belongs to a Page; with no Page there is nothing to choose for.
   */
  const saveInstagram = (mode) => {
    if (!value) return Promise.resolve(null);
    return savePlan(buildIdentityUpdate(planData, {
      pageId: value,
      pageName: currentPageName,
      instagram: mode,
    }));
  };

  return (
    <SettingsSection title="Identity">
      <SettingField
        lock={lock}
        label="Facebook Page"
        info="The Facebook Page your ad appears under, using its name and picture. Comments and follows go to that Page. This covers every ad in the campaign, not just this one."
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
        lock={lock}
        label="Instagram profile"
        info={hasLinkedAccount || !knowInstagram
          ? "Which account your ad appears under on Instagram. Use the linked Instagram account and a tap opens that profile. Use the Page instead and a tap opens your Facebook Page."
          : "No Instagram account is linked to this Page. Your ads still run on Instagram, using the Page's name and picture."}
      >
        {hasLinkedAccount || !knowInstagram ? (
          <SelectDrawer
            title="Instagram profile"
            description="Which account your ads post as on Instagram. Only the account linked to the Page above can be used, which is the same rule Meta applies."
            value={igMode}
            display={knowInstagram ? undefined : "Loading…"}
            options={[
              {
                value: "account",
                label: igName || "The Page's Instagram account",
                description: "Linked to the Page above. Carries its followers, comments and profile.",
              },
              {
                value: "page",
                label: "Use the Facebook Page",
                description: "Instagram shows the Page's name and picture instead, and follows the Page if either changes. A tap opens the Facebook Page, not an Instagram profile.",
              },
            ]}
            disabled={!isEditable || !knowInstagram || !value}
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
        lock={lock}
        label="Threads profile"
        info="Meta can show your ad on Threads. There is no separate Threads account to pick, so it appears under the Instagram account above."
      >
        <ReadOnlyValue>{runsAsPage || !igName ? "Uses the Page" : `Uses ${igName}`}</ReadOnlyValue>
      </SettingField>
    </SettingsSection>
  );
}
