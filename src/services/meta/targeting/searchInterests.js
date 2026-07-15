/**
 * Meta detailed-targeting interest search.
 *
 * Wraps the Graph API `/search?type=adinterest` endpoint — the same targeting
 * search Ads Manager's "Detailed targeting" box uses. Returns interest options
 * the user can add to an ad set. We keep only what the picker needs and Meta
 * needs back at push: the id + name (push sends these), plus audience size for
 * the user to judge how broad an interest is.
 */

import { createMetaClient } from "@/services/integrations/meta";

/** Format Meta's audience-size bounds into a compact "1.2M–1.5M people" string. */
function formatReach(lower, upper) {
  const abbr = (n) => {
    if (n == null) return null;
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
    if (n >= 1_000) return `${Math.round(n / 1_000)}K`;
    return String(n);
  };
  const lo = abbr(lower);
  const hi = abbr(upper);
  if (!lo && !hi) return null;
  if (lo && hi && lo !== hi) return `${lo}–${hi} people`;
  return `${hi || lo} people`;
}

/**
 * Search Meta's ad-interest taxonomy.
 * @param {string} accessToken
 * @param {string} query — free-text interest query (e.g. "yoga")
 * @param {{ limit?: number }} [opts]
 * @returns {Promise<Array<{ id, name, reach, path }>>}
 */
export async function searchAdInterests(accessToken, query, { limit = 25 } = {}) {
  const q = (query || "").trim();
  if (!q || !accessToken) return [];
  const client = createMetaClient(accessToken);
  const res = await client.request("/search", {
    params: { type: "adinterest", q, limit: String(limit) },
  });
  const rows = Array.isArray(res?.data) ? res.data : [];
  return rows
    .filter((r) => r?.id && r?.name)
    .map((r) => ({
      id: String(r.id),
      name: r.name,
      reach: formatReach(r.audience_size_lower_bound, r.audience_size_upper_bound),
      // Meta returns a category path like ["Interests", "Fitness", "Yoga"] —
      // the trailing context disambiguates same-named interests.
      path: Array.isArray(r.path) ? r.path.join(" › ") : null,
    }));
}
