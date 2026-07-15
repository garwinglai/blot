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

/**
 * Resolve plain interest NAMES to real Meta interest refs [{ id, name }].
 * The strategist LLM decides interest names (it can't know Meta's opaque ids),
 * so we look each up against the live taxonomy at build time and take the exact
 * name match when present, else the top result. Fail-OPEN per name: a lookup
 * that errors or finds nothing is skipped, so a bad name never blocks the plan —
 * the audience just stays broad for that slot.
 * @returns {Promise<Array<{ id, name }>>} deduped resolved interests
 */
export async function resolveInterestNames(accessToken, names, { max = 6 } = {}) {
  if (!accessToken || !Array.isArray(names)) return [];
  const out = [];
  const seen = new Set();
  for (const raw of names.slice(0, max)) {
    const q = (raw || "").trim();
    if (!q) continue;
    try {
      const results = await searchAdInterests(accessToken, q, { limit: 5 });
      const hit = results.find((r) => r.name.toLowerCase() === q.toLowerCase()) || results[0];
      if (hit && !seen.has(hit.id)) {
        seen.add(hit.id);
        out.push({ id: hit.id, name: hit.name });
      }
    } catch {
      // fail-open: skip this name, keep the audience broad for it
    }
  }
  return out;
}
