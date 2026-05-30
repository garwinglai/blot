/**
 * Meta Ad Library API
 *
 * Public competitor research. Uses an app access token (no per-user OAuth).
 * Requires identity confirmation at https://www.facebook.com/ID for the
 * developer on the app, plus Ad Library API access in App Review.
 *
 * Docs: https://www.facebook.com/ads/library/api
 */

const META_API_VERSION = "v25.0";
const META_API_BASE = `https://graph.facebook.com/${META_API_VERSION}`;

export const DEFAULT_AD_FIELDS = [
  "id",
  "page_id",
  "page_name",
  "ad_creative_bodies",
  "ad_creative_link_titles",
  "ad_creative_link_descriptions",
  "ad_creative_link_captions",
  "ad_snapshot_url",
  "ad_delivery_start_time",
  "ad_delivery_stop_time",
  "publisher_platforms",
  "languages",
  "currency",
];

const EU_DSA_FIELDS = ["eu_total_reach", "age_country_gender_reach_breakdown"];

export function getAppAccessToken() {
  const appId = process.env.META_APP_ID;
  const appSecret = process.env.META_APP_SECRET;
  if (!appId || !appSecret) {
    throw new Error("META_APP_ID and META_APP_SECRET must be configured");
  }
  return `${appId}|${appSecret}`;
}

async function adsArchiveRequest(params, { maxPages = 1 } = {}) {
  const token = getAppAccessToken();
  const collected = [];
  let url = new URL(`${META_API_BASE}/ads_archive`);
  url.searchParams.set("access_token", token);
  for (const [k, v] of Object.entries(params)) {
    if (v == null) continue;
    url.searchParams.set(k, Array.isArray(v) ? JSON.stringify(v) : String(v));
  }

  for (let page = 0; page < maxPages; page++) {
    const res = await fetch(url.toString());
    const data = await res.json();
    if (data.error) {
      const e = new Error(data.error.message || "Ad Library API error");
      e.code = data.error.code;
      e.metaError = data.error;
      throw e;
    }
    if (Array.isArray(data.data)) collected.push(...data.data);
    const next = data.paging?.next;
    if (!next) break;
    url = new URL(next);
  }
  return collected;
}

/**
 * Search competitor ads by Meta Page IDs.
 * Returns every active or inactive ad those pages have run.
 */
export async function searchAdsByPageIds({
  pageIds,
  countries = ["US"],
  status = "ACTIVE",
  fields = DEFAULT_AD_FIELDS,
  limit = 50,
  includeEuDsa = false,
  maxPages = 1,
}) {
  if (!Array.isArray(pageIds) || pageIds.length === 0) {
    throw new Error("pageIds must be a non-empty array");
  }
  const fieldList = includeEuDsa ? [...fields, ...EU_DSA_FIELDS] : fields;
  return adsArchiveRequest(
    {
      search_page_ids: pageIds,
      ad_reached_countries: countries,
      ad_active_status: status,
      ad_type: "ALL",
      fields: fieldList.join(","),
      limit,
    },
    { maxPages },
  );
}

/**
 * Search competitor ads by keyword(s) in ad copy.
 * Noisier than page-id search — gets every brand running ads on that term.
 *
 * Dev override: when META_AD_LIBRARY_USE_FIXTURE === "true", returns
 * pre-pulled ads from adLibraryFixture.js instead of hitting Meta. Used to
 * unblock UI/flow testing while identity verification is pending. The env
 * var is never set in production builds — when unset, this branch is dead
 * code that tree-shakes out.
 */
export async function searchAdsByTerms({
  searchTerms,
  countries = ["US"],
  status = "ACTIVE",
  fields = DEFAULT_AD_FIELDS,
  limit = 50,
  includeEuDsa = false,
  maxPages = 1,
}) {
  if (!searchTerms || typeof searchTerms !== "string") {
    throw new Error("searchTerms must be a non-empty string");
  }
  if (process.env.META_AD_LIBRARY_USE_FIXTURE === "true") {
    const { findFixtureFor } = await import("./adLibraryFixture");
    const fixture = findFixtureFor(searchTerms);
    return fixture.slice(0, limit);
  }
  const fieldList = includeEuDsa ? [...fields, ...EU_DSA_FIELDS] : fields;
  return adsArchiveRequest(
    {
      search_terms: searchTerms,
      ad_reached_countries: countries,
      ad_active_status: status,
      ad_type: "ALL",
      fields: fieldList.join(","),
      limit,
    },
    { maxPages },
  );
}

/**
 * Combined competitor research entry point.
 * Prefers page IDs (precise) when provided, falls back to keyword search.
 */
export async function getCompetitorAds({ pageIds, searchTerms, ...opts } = {}) {
  if (Array.isArray(pageIds) && pageIds.length > 0) {
    return searchAdsByPageIds({ pageIds, ...opts });
  }
  if (searchTerms) {
    return searchAdsByTerms({ searchTerms, ...opts });
  }
  throw new Error("Provide either pageIds or searchTerms");
}
