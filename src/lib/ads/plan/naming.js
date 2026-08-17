/**
 * Single source of truth for DISPLAY names across the ad hierarchy —
 * campaign, ad set, ad. Auto-generated from plan_data + creative data, and
 * editable everywhere: a stored `name_override` always wins over the derived
 * name, so a user rename sticks without freezing the auto-name for siblings.
 *
 * Convention (locked 2026-07-15) — pipe-delimited, plain words, no codes:
 *   Campaign: {Product} | {Objective} | {Funnel} | {YYYY-MM}
 *   Ad set:   {Audience} | {Geo}              (placement only when isolated)
 *   Ad:       {Angle} | {Format} | {Ratio}    (+ vN on a refresh)
 *
 * Each level names the variable that lives AT that level (mirrors the Meta
 * hierarchy): campaign = the strategy, ad set = the who, ad = what they see.
 * Name only what's unique at each level — the tree already carries the rest.
 *
 * Pure — no IO. Callers persist any override; this only derives.
 */

import { creativeMediaType } from "@/lib/ads/creative/creativeGenEstimate";
import { deriveGeoNameToken } from "./helpers/geoSummary";

const JOIN = " | ";
const clean = (s) => (typeof s === "string" ? s.trim() : "");
const join = (parts) => parts.map(clean).filter(Boolean).join(JOIN);

// ── Campaign ─────────────────────────────────────────────────────────────

const OBJECTIVE_LABELS = {
  OUTCOME_SALES: "Sales",
  OUTCOME_LEADS: "Leads",
  OUTCOME_TRAFFIC: "Traffic",
  OUTCOME_AWARENESS: "Awareness",
  OUTCOME_ENGAGEMENT: "Engagement",
  OUTCOME_APP_PROMOTION: "App",
  SALES: "Sales",
  LEADS: "Leads",
  TRAFFIC: "Traffic",
  AWARENESS: "Awareness",
  ENGAGEMENT: "Engagement",
  APP: "App",
};

export function objectiveLabel(objective) {
  return OBJECTIVE_LABELS[objective] || "Sales";
}

/**
 * "YYYY-MM" from an optional "YYYY-MM-DD" start date. Parses the parts
 * directly (never new Date(str), which reads UTC midnight and can shift the
 * month across timezones). Falls back to the current month when absent.
 */
export function formatCampaignMonth(startDate) {
  const m = typeof startDate === "string" && startDate.match(/^(\d{4})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}`;
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

/**
 * {Product} | {Objective} | {Funnel} | {YYYY-MM}
 * The month versions the name so two campaigns for the same product don't
 * collide, and keeps the list sortable. audienceType "warm" → Retargeting.
 */
export function buildCampaignName({ productName, objective, audienceType, startDate } = {}) {
  const product = clean(productName);
  if (!product || product === "Campaign") return "Campaign";
  const funnel = audienceType === "warm" ? "Retargeting" : "Prospecting";
  return join([product, objectiveLabel(objective), funnel, formatCampaignMonth(startDate)]);
}

// ── Ad set ───────────────────────────────────────────────────────────────

/**
 * Where an ad set actually delivers, short enough to sit in a name.
 *
 * Reads the SAME shapes the brief's Region row reads (deriveGeoNameToken), so a
 * local-radius ad set can never be named after a country it isn't targeting.
 * This used to look only at `countries` and default to "US", which is how a
 * 15-mile Atlanta radius got labelled US in the plan and in Meta.
 */
export function geoLabel(adSet, planData) {
  const t = adSet?.targeting_core || adSet?.targeting || {};
  const geo = t.geo_locations || t;
  return (
    deriveGeoNameToken({ ...geo, local_address: geo.local_address || t.local_address })
    || deriveGeoNameToken(planData?.geo)
    || "US"
  );
}

/**
 * The PLATFORM-facing ad set name, the one transform.js sends to Meta.
 *
 * Kept in the older "Funnel — Geo" shape (not the app's pipe convention) because
 * it lands in the owner's Ads Manager and in every insights row keyed by
 * adset_name, where a rename orphans history. Both halves are derived from
 * facts: the role we assigned, and the geo we are actually targeting.
 */
export function buildAdSetLabel(audienceRole, geo) {
  const role = clean(audienceRole).toLowerCase();
  const funnel =
    role === "retention" || role === "retargeting" || role === "warm"
      ? "Retargeting"
      : role === "lookalike"
        ? "Lookalike"
        : "Prospecting";
  return `${funnel} — ${deriveGeoNameToken(geo) || "US"}`;
}

/**
 * The audience an ad set targets, named the way a media buyer scans it. Order
 * matters: retargeting reads first (it's the clearest signal), then a named
 * lookalike, then interests, else broad. This is the ad set's identity.
 */
export function audienceLabel(adSet) {
  if (!adSet) return "Broad";
  const role = clean(adSet.ad_set_role || adSet.role).toLowerCase();
  if (role === "retargeting" || role === "warm" || role === "retention") {
    const days = adSet.retention_window_days || adSet.retargeting_window_days;
    return days ? `Retargeting ${days}d` : "Retargeting";
  }
  const t = adSet.targeting_core || adSet.targeting || {};
  const lal = (t.custom_audiences || []).find((a) => /lookalike|lal/i.test(a?.name || a?.type || ""));
  if (lal) return clean(lal.name) || "Lookalike";
  const interests = (t.flexible_spec?.[0]?.interests || t.interests || [])
    .map((i) => clean(i?.name))
    .filter(Boolean);
  if (interests.length) return `Interest: ${interests.slice(0, 2).join(", ")}`;
  return "Broad";
}

/** {Audience} | {Geo} — override wins. */
export function buildAdSetName(adSet, { planData } = {}) {
  const override = clean(adSet?.name_override);
  if (override) return override;
  return join([audienceLabel(adSet), geoLabel(adSet, planData)]);
}

/**
 * "Ad set 1 | Broad | US" — the media-buyer nav label: the ad set's ordinal
 * (its position in the campaign, the way Meta numbers them) plus its identity.
 * Used wherever ad sets are listed for navigation — the Ads page nav, the
 * add-ad picker, and the Ad sets page rail — so the ordinal disambiguates two
 * sets that happen to share an audience + geo.
 */
export function adSetNavLabel(adSet, index, { planData } = {}) {
  const n = (Number.isInteger(index) ? index : 0) + 1;
  return join([`Ad set ${n}`, buildAdSetName(adSet, { planData })]);
}

// ── Ad ───────────────────────────────────────────────────────────────────

/** Static / Video / Carousel — from what the creative actually carries. */
export function formatLabel(creative) {
  const explicit = clean(creative?.format).toLowerCase();
  if (explicit === "video" || creative?.is_video) return "Video";
  // ⚠️ A COHORT BOX DOES NOT CARRY `format`. It carries media_type and, before anything is
  // generated, angle.recommended_format — so a video ad read as "Static" everywhere in the
  // editor. Seen live: an ad titled "Machine Washable | Static" sitting directly above a
  // Format field that said "Video — set by the asset", next to a playable clip.
  // creativeMediaType is the existing resolver for exactly this precedence; a third
  // definition of "is this a video" is how the first two got out of step.
  if (creativeMediaType(creative) === "video") return "Video";
  // LENGTH, not existence. Every cohort box carries `cards: []` whether or not it
  // is a carousel, and Array.isArray([]) is true — so every single-image ad in the
  // editor was named "... | Carousel".
  if (explicit === "carousel" || creativeMediaType(creative) === "carousel"
      || (creative?.cards || []).length > 0) return "Carousel";
  return "Static";
}

/**
 * The ad's ratio token. Blot generates a multi-ratio set per creative, so a
 * single primary ratio isn't meaningful — return null (omitted from the name)
 * when the ad carries more than one aspect, and the specific ratio only when
 * it's pinned to one.
 */
export function ratioLabel(creative) {
  const variants = creative?.asset_variants;
  if (variants && typeof variants === "object") {
    const keys = Object.keys(variants);
    if (keys.length === 1) return keys[0];
    if (keys.length > 1) return null; // multi-ratio set — no single ratio to name
  }
  return clean(creative?.ratio) || null;
}

/**
 * A stored angle_id back into words: `agency_level_output` → "Agency level output".
 *
 * ⚠️ FOR NAMES THAT LEAVE BLOT. The push writes ad names into Meta, where the
 * owner reads them in Ads Manager next to their other campaigns, and it had only
 * the slug to work with — so a real ad shipped named "3,000 free credits. No
 * agency fees. — agency_level_output_at_a_fraction_of_the_price" (observed
 * 2026-08-17). An internal id is not a name, and the convention at the top of
 * this file is explicit that these are plain words, no codes.
 *
 * Prefer a real `angle.label` wherever one is in hand; this is the recovery path
 * for the push, which only ever sees the id. Capped because Ads Manager truncates
 * and a name nobody can read defeats the point.
 */
export function angleLabelFromId(angleId, { maxLength = 60 } = {}) {
  const raw = clean(angleId).replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  if (!raw) return "";
  const sentence = raw.charAt(0).toUpperCase() + raw.slice(1);
  if (sentence.length <= maxLength) return sentence;
  // Cut on a word boundary so the tail is never a half-word.
  const cut = sentence.slice(0, maxLength);
  const lastSpace = cut.lastIndexOf(" ");
  return (lastSpace > 20 ? cut.slice(0, lastSpace) : cut).trim();
}

/** {Angle} | {Format} | {Ratio} — override wins; ratio omitted when multi. */
export function buildAdName(creative, { fallbackIndex } = {}) {
  const override = clean(creative?.name_override);
  if (override) return override;
  const angle = clean(creative?.angle?.label) || clean(creative?.angle?.framework);
  // Format + ratio only qualify a real angle. With no angle the box is empty
  // (nothing built yet), so fall back to the ordinal — matching the old
  // "Ad N" until it's built.
  if (angle) return join([angle, formatLabel(creative), ratioLabel(creative)]);
  const n = Number.isInteger(fallbackIndex) ? fallbackIndex : creative?.ad_index;
  return `Ad ${(Number.isInteger(n) ? n : 0) + 1}`;
}
