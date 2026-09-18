/**
 * URL tracking parameters (UTMs) for a campaign.
 *
 * Blot auto-tags every ad's destination so clicks show up correctly in the
 * user's analytics. The template is campaign-wide; `utm_content` is what makes
 * one ad's clicks tellable from another's. Users can edit, add, or remove rows.
 * Two tokens are resolved here:
 *   {campaign} → the campaign name
 *   {ad}       → Meta's own {{ad.id}} macro (see below)
 *
 * ⚠️ {ad} USED TO BE THE ANGLE ID, AND THAT COULD NOT IDENTIFY AN AD. Blot runs
 * several ads per angle, so every ad in an angle sent the same utm_content and
 * their clicks merged in analytics. Worse, one creative fanned into a
 * prospecting AND a retention ad set reported identically, so paid retargeting
 * looked like cold traffic.
 *
 * `{{ad.id}}` fixes both, and only Meta can: an Ad object belongs to exactly one
 * ad set and its adset_id cannot be updated, so the same creative in two ad sets
 * is two Ads with two ids. Meta substitutes the macro when the ad renders —
 * documented for `url_tags` in the Marketing API, with an official code sample:
 * https://developers.facebook.com/docs/instagram/ads-api/guides/url-tags-for-tracking/
 *
 * A missing template falls back to DEFAULT_URL_PARAMS, so tracking works with
 * zero setup and the editor pre-fills Blot's decision for the user to adjust.
 */

/** Meta's per-ad macro. Substituted by Meta at render, never by us. */
export const AD_ID_MACRO = "{{ad.id}}";

/**
 * ⚠️ THESE TWO ARE NOT CONFIRMED FOR THE API AND ARE HERE TO BE MEASURED.
 *
 * Meta's Ads Manager help lists `{{placement}}` and `{{site_source_name}}`, but
 * the Marketing API's own `url_tags` documentation lists only the six id/name
 * macros. No official source says either way for the API, so these ship as an
 * experiment, not as a guarantee.
 *
 * ⚠️ AND THE DOCUMENTED PLACEMENT TABLE HAS A HOLE IN IT. It covers
 * facebook_feed, facebook_instream, facebook_marketplace, facebook_right_column,
 * instagram_feed, instagram_stories, messenger_inbox,
 * messenger_sponsored_messages, threads_stream and the two audience_network
 * values — and says nothing about Reels, which is a large share of delivery.
 * What Meta emits for a placement outside that table is undocumented: an empty
 * value, a missing key, or the literal token. Meta's own guidance is that an
 * empty parameter value is a bad state.
 *
 * HOW TO SETTLE IT: run one campaign that delivers across Feed, Stories and
 * Reels, then read the raw landing-page URLs in analytics for a day.
 *   - a numeric/enum utm_term on every hit → both work, delete this note
 *   - blank utm_term on Reels only → drop utm_term, keep site_source_name
 *   - literal "{{placement}}" arriving → the API ignores these macros, drop both
 * They are ordinary rows in the template, so the owner can delete them from any
 * ad's URL parameters without a code change.
 */
export const PLACEMENT_MACRO = "{{placement}}";
export const SITE_SOURCE_MACRO = "{{site_source_name}}";

export const DEFAULT_URL_PARAMS = [
  { key: "utm_source", value: "meta" },
  { key: "utm_medium", value: "paid" },
  { key: "utm_campaign", value: "{campaign}" },
  { key: "utm_content", value: "{ad}" },
  // Where the ad was seen. utm_term is the free slot under Meta (there are no
  // keywords to put in it) and GA4 collects it as a first-class dimension,
  // unlike an invented key.
  { key: "utm_term", value: PLACEMENT_MACRO },
  // Which app. Largely implied by the placement, and kept anyway because it is
  // the control in the experiment below: if a Reels impression reports a blank
  // utm_term but site_source_name=ig, the placement macro is the thing at fault
  // rather than the whole mechanism.
  { key: "site_source_name", value: SITE_SOURCE_MACRO },
];

/** The template a plan uses — its own if set, else Blot's default. */
export function getPlanUrlParams(planData) {
  const rows = planData?.tracking?.url_params;
  return Array.isArray(rows) && rows.length ? rows : DEFAULT_URL_PARAMS;
}

/** Replace {campaign} / {ad} tokens in a value; unknown tokens are left as-is. */
function resolveValue(value, { campaignName }) {
  return String(value ?? "")
    .replaceAll("{campaign}", campaignName || "")
    .replaceAll("{ad}", AD_ID_MACRO);
}

/**
 * Resolve a template to concrete { key, value } pairs. Rows without a key, or
 * whose value resolves to empty, are dropped so we never write a dangling
 * `?utm_content=` — Meta's own guidance is that an empty value is a bad state.
 */
export function resolveUrlParams(rows, { campaignName } = {}) {
  const list = Array.isArray(rows) && rows.length ? rows : DEFAULT_URL_PARAMS;
  const out = [];
  const seen = new Set();
  for (const r of list) {
    const key = String(r?.key ?? "").trim();
    if (!key || seen.has(key)) continue;
    const value = resolveValue(r?.value, { campaignName }).trim();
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
 * ⚠️ EXCEPT META'S OWN MACRO BRACES, WHICH MUST GO OVER THE WIRE RAW. Percent-
 * encoding `{{ad.id}}` to `%7B%7Bad.id%7D%7D` is the single most-reported way
 * this feature fails: Meta stops recognising the token, substitutes nothing, and
 * the encoded literal lands in the customer's analytics instead of an ad id.
 * Nothing warns you — the write succeeds. `assertMacrosIntact` is the guard.
 *
 * Returns null when nothing resolves, so callers can omit the field entirely.
 */
export function buildUrlTags(rows, { campaignName } = {}) {
  const resolved = resolveUrlParams(rows, { campaignName });
  if (!resolved.length) return null;
  const tags = resolved
    .map(({ key, value }) => `${encodeURIComponent(key)}=${encodeMacroSafe(value)}`)
    .join("&");
  assertMacrosIntact(tags);
  return tags;
}

/** Percent-encode a value, then restore Meta's macro delimiters. */
function encodeMacroSafe(value) {
  return encodeURIComponent(value).replaceAll("%7B%7B", "{{").replaceAll("%7D%7D", "}}");
}

/**
 * Refuse to ship a url_tags string carrying encoded braces. It would be accepted
 * by Meta and silently never substituted, so failing loudly at push beats
 * discovering it in a month of unusable analytics.
 */
export function assertMacrosIntact(tags) {
  if (typeof tags === "string" && /%7B%7B/i.test(tags)) {
    throw new Error(`url_tags has percent-encoded macro braces, which Meta will not substitute: ${tags}`);
  }
  return tags;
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
