/**
 * Fill TikTok / LinkedIn / Instagram from each business's own website.
 *
 * Cost: FREE per business in the normal case — a plain HTTP fetch. The one
 * exception is a business swept before website_url existed, whose url costs a
 * single ScrapeCreators call (~$0.002) to recover. After that it is cached on
 * the row forever.
 */

import { fetchAdvertiserAds } from "@/services/scrapeCreators/adLibrary";
import { scrapeSocials } from "./scrapeSocials";
import { listMissingSocials, setSocials } from "./prospectStore";

/** Websites fetched per request. ~2-4s each, comfortably inside the 300s cap. */
const PER_BATCH = 10;

/** Recover the advertiser's website from one of their ads. One paid call. */
async function findWebsite(pageId) {
  try {
    const { ads } = await fetchAdvertiserAds({ pageId, limit: 5, activeOnly: true });
    for (const ad of ads) if (ad.link_url) return ad.link_url;
  } catch (err) {
    console.error(`[prospects] website lookup ${pageId}:`, err?.message);
  }
  return null;
}

/**
 * @param {string|null} listId — scope to one list
 * @param {number} limit
 * @returns {Promise<{attempted, instagram, tiktok, linkedin, failed, remaining}>}
 */
export async function resolveSocialsBatch(listId, limit = PER_BATCH) {
  const pending = await listMissingSocials(listId, Math.min(limit, PER_BATCH));
  const tally = { attempted: 0, instagram: 0, tiktok: 0, linkedin: 0, failed: 0 };

  // ⚠️ SEQUENTIAL, NOT Promise.all. These are fetches against other people's
  // servers; firing ten at once is rude and gets us rate-limited or blocked,
  // which would cost far more coverage than the seconds it saves.
  for (const row of pending) {
    tally.attempted++;
    const website = row.website_url || (await findWebsite(row.page_id));
    const found = await scrapeSocials(website);
    if (!found.ok) tally.failed++;
    if (found.instagram) tally.instagram++;
    if (found.tiktok) tally.tiktok++;
    if (found.linkedin) tally.linkedin++;

    await setSocials(row.page_id, {
      websiteUrl: website,
      ...found,
      // A companies-verified handle outranks a website read; see setSocials.
      keepInstagram: row.instagram_source === "companies" && Boolean(row.instagram_handle),
    });
  }

  const remaining = (await listMissingSocials(listId, 1)).length > 0;
  return { ...tally, remaining };
}
