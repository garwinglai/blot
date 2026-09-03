/**
 * One batch of advertiser discovery. Keyword-sweeps the Ad Library, dedupes to
 * unique Meta pages, and upserts them.
 *
 * ⚠️ BATCHED BECAUSE OF THE 300s FUNCTION CEILING, NOT FOR TIDINESS. Reaching
 * 1000 unique advertisers takes ~60 provider calls at ~2-4s each; doing that in
 * one request would time out on Vercel and lose every row it had gathered. Each
 * call here does a few pages, upserts what it found, and hands back a cursor —
 * so a sweep that dies halfway has still banked its progress.
 *
 * The caller (the admin page) loops until `done` or the target is reached.
 */

import { scGet } from "@/services/scrapeCreators/client";
import { linkUrl } from "@/services/scrapeCreators/adLibrary";
import { SWEEP_KEYWORDS } from "./sweepKeywords";
import { extractInstagramHandle } from "./extractInstagram";
import { upsertProspects, countProspects } from "./prospectStore";
import { addMembers } from "./listStore";

/** Provider calls per request. 6 x ~4s sits well inside the 300s ceiling. */
const CALLS_PER_BATCH = 6;
/**
 * Pages to walk per keyword before moving on.
 *
 * ⚠️ RAISED FROM 4 WHEN THE KEYWORDS GOT NARROWER. "sea moss gel" returns 5
 * advertisers where "supplements" returned 30, so the same page depth over a
 * sharper list yields far fewer businesses. Costs nothing on a narrow keyword —
 * the cursor runs out and the sweep moves on by itself — and recovers the volume
 * on the ones that do go deep.
 */
const PAGES_PER_KEYWORD = 6;

/** One ScrapeCreators ad -> a prospect row. */
function toProspect(ad, keyword) {
  const s = ad.snapshot || {};
  const handle = extractInstagramHandle(s);
  // Their website, free, from the ad itself — 83% of ads carry one. This is what
  // the socials pass reads for TikTok/LinkedIn, so capturing it during the sweep
  // is the difference between free and one paid lookup per business.
  const site = linkUrl(s);
  return {
    page_id: String(ad.page_id),
    page_name: ad.page_name || s.page_name || "Unknown business",
    category: s.page_categories?.[0] || null,
    page_likes: Number.isFinite(s.page_like_count) ? s.page_like_count : null,
    instagram_handle: handle,
    instagram_source: handle ? "ad_library" : null,
    // ⚠️ OMITTED WHEN ABSENT, never sent as null. upsertProspects spreads this
    // straight into the row, so a null here would wipe a website an earlier
    // sweep had already found.
    ...(site && { website_url: site }),
    found_via: keyword,
  };
}

/**
 * @param {string} listId — the saved list this sweep is filling
 * @param {Object} state — { keywordIndex, page, cursor } from the previous batch
 * @param {number} target — stop once the LIST holds this many prospects
 * @returns {Promise<{state, total, added, done, keyword}>}
 */
export async function sweepBatch(listId, state = {}, target = 1000) {
  if (!listId) throw new Error("sweepBatch needs a listId");
  let { keywordIndex = 0, page = 0, cursor = null } = state;
  let added = 0;

  for (let call = 0; call < CALLS_PER_BATCH; call++) {
    if (keywordIndex >= SWEEP_KEYWORDS.length) break;
    const keyword = SWEEP_KEYWORDS[keywordIndex];

    let json;
    try {
      json = await scGet("/v1/facebook/adLibrary/search/ads", {
        query: keyword, country: "US", cursor, search_type: "keyword_unordered",
      });
    } catch (err) {
      // One bad keyword must not end the sweep. Skip to the next and keep the
      // rows already banked — a provider 500 on "botox" is not a reason to lose
      // the other 49 keywords.
      console.error(`[prospects] "${keyword}" failed:`, err?.message);
      keywordIndex++; page = 0; cursor = null;
      continue;
    }

    const ads = Array.isArray(json.searchResults) ? json.searchResults : [];
    // Dedupe within the batch too: one page routinely carries 3 ads by the same
    // advertiser, and upserting the same page_id 3 times in one payload errors.
    const byPage = new Map();
    for (const ad of ads) {
      if (ad?.page_id && !ad.page_is_deleted) byPage.set(String(ad.page_id), toProspect(ad, keyword));
    }
    if (byPage.size) {
      const found = [...byPage.values()];
      // ⚠️ ORDER MATTERS. Membership has a foreign key onto prospect_businesses,
      // so the business rows must exist before they can be added to the list.
      added += (await upsertProspects(found)).added;
      await addMembers(listId, found);
    }

    cursor = json.cursor || null;
    page++;
    if (!cursor || page >= PAGES_PER_KEYWORD) { keywordIndex++; page = 0; cursor = null; }
  }

  const { total } = await countProspects(listId);
  const exhausted = keywordIndex >= SWEEP_KEYWORDS.length;
  return {
    state: { keywordIndex, page, cursor },
    total, added,
    done: exhausted || total >= target,
    exhausted,
    keyword: SWEEP_KEYWORDS[keywordIndex] || null,
  };
}
