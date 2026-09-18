/**
 * The identity the ads ALREADY in a live ad set run under.
 *
 * ⚠️ A LIVE AD SET IS ITS OWN ANSWER. When Blot adds a creative to an ad set
 * that is already running, the new ad sits beside ads the owner launched, maybe
 * months ago, maybe under a Page they have since changed. Resolving the Page
 * from the account default instead posted the refresh as a DIFFERENT advertiser
 * than the ads next to it, in the same ad set, with nothing on screen saying so.
 *
 * Reading the siblings also carries their Instagram identity forward for free,
 * including a page-backed one — so a refresh inherits whatever the launch
 * resolved rather than resolving it a second time and possibly differently.
 *
 * ⚠️ `instagram_actor_id` on the read side is `instagram_user_id` on the write
 * side. Meta renamed the write field and kept the old name on reads.
 */
import { createMetaClient } from "@/services/integrations/meta";

/** Identity off one creative, whichever of the two shapes carries it. */
function identityOf(creative) {
  const spec = creative?.object_story_spec || null;
  return {
    pageId: spec?.page_id ? String(spec.page_id) : null,
    instagramUserId: creative?.instagram_actor_id
      ? String(creative.instagram_actor_id)
      : spec?.instagram_user_id
        ? String(spec.instagram_user_id)
        : null,
  };
}

/**
 * @param {string} accessToken
 * @param {string} adSetId
 * @returns {Promise<{ pageId: string|null, instagramUserId: string|null }>}
 *   Nulls when the ad set has no ads yet, when their creatives carry no identity,
 *   or when the read fails — every caller treats that as "fall back", never as
 *   "there is no Page".
 */
export async function fetchLiveAdSetIdentity(accessToken, adSetId) {
  const none = { pageId: null, instagramUserId: null };
  if (!accessToken || !adSetId) return none;
  const client = createMetaClient(accessToken);
  try {
    // Narrow on purpose: two nested creative fields, no insights. getAds would
    // fetch every ad field and an insights call per ad to answer this.
    const res = await client.request(`/${adSetId}/ads`, {
      params: { fields: "creative{object_story_spec,instagram_actor_id}", limit: "25" },
    });
    // The first ad that names a Page wins. Meta allows siblings to differ, and
    // there is no tie-break worth inventing: any of them is the company the
    // owner is already advertising as in this ad set.
    for (const ad of res?.data || []) {
      const found = identityOf(ad?.creative);
      if (found.pageId) return found;
    }
    return none;
  } catch (e) {
    console.warn("[fetchLiveAdSetIdentity] failed:", e.message);
    return none;
  }
}
