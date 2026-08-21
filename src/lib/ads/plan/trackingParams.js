/**
 * URL tracking parameters (UTMs) for a campaign.
 *
 * Blot auto-tags every ad's destination so clicks show up correctly in the
 * user's analytics. The template is campaign-wide — source / medium / campaign
 * are constant — while `utm_content` varies per ad via the {ad} token (each
 * ad's angle id). Users can edit, add, or remove rows; two tokens are resolved
 * at push time:
 *   {campaign} → the campaign name
 *   {ad}       → this ad's angle id
 *
 * A missing template falls back to DEFAULT_URL_PARAMS, so tracking works with
 * zero setup and the editor pre-fills Blot's decision for the user to adjust.
 */

export const DEFAULT_URL_PARAMS = [
  { key: "utm_source", value: "meta" },
  { key: "utm_medium", value: "paid" },
  { key: "utm_campaign", value: "{campaign}" },
  { key: "utm_content", value: "{ad}" },
];

/** The template a plan uses — its own if set, else Blot's default. */
export function getPlanUrlParams(planData) {
  const rows = planData?.tracking?.url_params;
  return Array.isArray(rows) && rows.length ? rows : DEFAULT_URL_PARAMS;
}

/** Replace {campaign} / {ad} tokens in a value; unknown tokens are left as-is. */
function resolveValue(value, { campaignName, angleId }) {
  return String(value ?? "")
    .replaceAll("{campaign}", campaignName || "")
    .replaceAll("{ad}", angleId || "");
}

/**
 * Resolve a template to concrete { key, value } pairs for one ad. Rows without
 * a key, or whose value resolves to empty (e.g. {ad} on an ad with no angle
 * id), are dropped so we never write a dangling `?utm_content=`.
 */
export function resolveUrlParams(rows, { campaignName, angleId } = {}) {
  const list = Array.isArray(rows) && rows.length ? rows : DEFAULT_URL_PARAMS;
  const out = [];
  const seen = new Set();
  for (const r of list) {
    const key = String(r?.key ?? "").trim();
    if (!key || seen.has(key)) continue;
    const value = resolveValue(r?.value, { campaignName, angleId }).trim();
    if (!value) continue;
    seen.add(key);
    out.push({ key, value });
  }
  return out;
}

/**
 * The resolved params as a Meta `url_tags` string.
 *
 * ⚠️ THIS IS WHERE THE TAGS BELONG, NOT ON THE LINK. `url_tags` is the field
 * Ads Manager surfaces as Tracking → URL parameters; Meta merges it into the
 * destination at click time. Baking the same tags into object_story_spec.link
 * also works, but leaves that panel empty — so the tags look missing, and
 * anything typed into the panel later collides with a link that already
 * carries its own set.
 *
 * Format probed against the live API (v23.0), not read off the docs: Meta
 * stores the string verbatim. So no leading "?" (it is kept literally, which
 * would corrupt the first key) and every key and value percent-encoded here —
 * a raw campaign name like "Blot | Leads | 2026-08" is stored with its spaces
 * and pipes intact otherwise.
 *
 * Returns null when nothing resolves, so callers can omit the field entirely.
 */
export function buildUrlTags(rows, { campaignName, angleId } = {}) {
  const resolved = resolveUrlParams(rows, { campaignName, angleId });
  if (!resolved.length) return null;
  return resolved
    .map(({ key, value }) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join("&");
}

/** Append resolved params to a URL, preserving any params already on it. */
export function applyUrlParams(url, resolvedParams) {
  if (!url) return url;
  try {
    const u = new URL(url);
    for (const { key, value } of resolvedParams) u.searchParams.set(key, value);
    return u.toString();
  } catch {
    return url;
  }
}
