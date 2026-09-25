/**
 * Single source of truth for names across the ad hierarchy — campaign, ad set,
 * ad. The name shown in Blot is the name that lands in Ads Manager, so an owner
 * can find one from the other. A stored `name_override` always wins over the
 * derived name, so a user rename sticks without freezing the auto-name for
 * siblings.
 *
 * Convention — pipe-delimited, plain words, no codes:
 *   Campaign: {Objective} | {Product} [by Blot]
 *   Ad set:   {Optimization event} | {Audience} | {Location}
 *   Ad:       {Angle} | {Format} | {Launch date MM-DD-YYYY}
 *
 * Each level names the variable that lives AT that level (mirrors the Meta
 * hierarchy): campaign = the strategy, ad set = the who, ad = what they see.
 *
 * Pure — no IO. Callers persist any override; this only derives.
 */

import { creativeMediaType } from "@/lib/ads/creative/creativeGenEstimate";
import { normalizeToBlotObjective } from "@/lib/ads/business/objectiveMapping";
import { formatDate } from "@/lib/utils/dateFormat";
import { deriveGeoNameToken } from "./helpers/geoSummary";
import { resolveAdSetEvent } from "./resolveOptimization";
import { labelEvent } from "./optimizationEventLabels";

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
 * {Objective} | {Product} [by Blot]
 *
 * The tag marks what Blot made in an ad account that also holds the owner's own
 * campaigns. The product keeps two campaigns with the same objective apart, in
 * the campaign list and in utm_campaign, which resolves to this name. An objective
 * not chosen yet is left out rather than guessed.
 */
export function buildCampaignName({ productName, objective } = {}) {
  const product = clean(productName);
  const label = OBJECTIVE_LABELS[objective] || OBJECTIVE_LABELS[normalizeToBlotObjective(objective)];
  const head = join([label, product === "Campaign" ? "" : product]);
  return `${head || "New campaign"} [by Blot]`;
}

// ── Ad set ───────────────────────────────────────────────────────────────

/**
 * Where an ad set actually delivers, short enough to sit in a name.
 *
 * Reads the SAME shapes the brief's Region row reads (deriveGeoNameToken), so a
 * local-radius ad set can never be named after a country it isn't targeting.
 */
export function geoLabel(adSet, planData) {
  const t = adSet?.targeting_core || adSet?.targeting || {};
  return deriveGeoNameToken(t.geo_locations || t) || deriveGeoNameToken(planData?.geo) || "US";
}

/**
 * What the ad set optimizes for: "Purchase", "Lead", "Link click". Read through
 * resolveAdSetEvent, the precedence push uses, so the name says the event Meta
 * is given. Null until the plan has an objective.
 */
export function eventLabel(adSet, planData) {
  const resolved = planData ? resolveAdSetEvent(planData, adSet) : null;
  if (!resolved) return null;
  // The owner's own pixel event goes by its own name. Its pipes would read as separators.
  if (resolved.customEvent) return resolved.customEvent.replace(/\s*\|\s*/g, " - ");
  return labelEvent(resolved.event);
}

/** Advantage+ audience, in any of the shapes the plan builders store it. */
function advantageAudienceOn(adSet) {
  const t = adSet?.targeting_core || adSet?.targeting || {};
  const flag = t.advantage_audience ?? t.targeting_automation?.advantage_audience ?? adSet?.advantage_audience;
  return flag === true || flag === 1;
}

/**
 * The audience an ad set targets, named the way a media buyer scans it. Order
 * matters: retargeting reads first (it's the clearest signal), then Advantage+
 * (Meta finds the people, so any interests on it are only a starting point),
 * then a named lookalike, then interests, else broad.
 */
export function audienceLabel(adSet) {
  if (!adSet) return "Broad";
  const role = clean(adSet.ad_set_role || adSet.role).toLowerCase();
  if (role === "retargeting" || role === "warm" || role === "retention") {
    const days = adSet.retention_window_days || adSet.retargeting_window_days;
    return days ? `Retargeting ${days}d` : "Retargeting";
  }
  if (advantageAudienceOn(adSet)) return "Adv+";
  const t = adSet.targeting_core || adSet.targeting || {};
  const lal = (t.custom_audiences || []).find((a) => /lookalike|lal/i.test(a?.name || a?.type || ""));
  if (lal) return clean(lal.name) || "Lookalike";
  const interests = (t.flexible_spec?.[0]?.interests || t.interests || [])
    .map((i) => clean(i?.name))
    .filter(Boolean);
  if (interests.length) return `Interest: ${interests.slice(0, 2).join(", ")}`;
  return "Broad";
}

/**
 * {Event} | {Audience} | {Location} — override wins.
 *
 * Push derives the name here at launch rather than sending a name stored at plan
 * build, so an event, audience or region edited afterwards is in the name Meta gets.
 */
export function buildAdSetName(adSet, { planData } = {}) {
  const override = clean(adSet?.name_override);
  if (override) return override;
  return join([eventLabel(adSet, planData), audienceLabel(adSet), geoLabel(adSet, planData)]);
}

/**
 * "Ad set 1 | Lead | Adv+ | US" — the media-buyer nav label: the ad set's ordinal
 * (its position in the campaign, the way Meta numbers them) plus its identity.
 * Used wherever ad sets are listed for navigation — the Ads page nav, the
 * add-ad picker, and the Ad sets page rail — so the ordinal disambiguates two
 * sets that happen to share a name.
 */
export function adSetNavLabel(adSet, index, { planData } = {}) {
  const n = (Number.isInteger(index) ? index : 0) + 1;
  return join([`Ad set ${n}`, buildAdSetName(adSet, { planData })]);
}

// ── Ad ───────────────────────────────────────────────────────────────────

/** Image / Video / Carousel — from what the creative actually carries. */
export function formatLabel(creative) {
  const explicit = clean(creative?.format).toLowerCase();
  if (explicit === "video" || creative?.is_video) return "Video";
  // ⚠️ A cohort box does not carry `format` — it carries media_type and, before
  // anything is generated, angle.recommended_format. creativeMediaType is the
  // existing resolver for that precedence; a second definition of "is this a
  // video" here would drift out of step with it.
  if (creativeMediaType(creative) === "video") return "Video";
  // LENGTH, not existence. Every cohort box carries `cards: []` whether or not it
  // is a carousel, and Array.isArray([]) is true — so every single-image ad in the
  // editor was named "... | Carousel".
  if (explicit === "carousel" || creativeMediaType(creative) === "carousel"
      || (creative?.cards || []).length > 0) return "Carousel";
  return "Image";
}

/**
 * The buyer motivation an angle attacks (ANGLE_STRATEGIES), as a name reads it.
 * It is the angle's stable identity, the same key the analyzer compares angles on
 * across campaigns, so ads group by it in Ads Manager too.
 */
export const ANGLE_LABELS = {
  pain: "Pain",
  urgency: "Urgency",
  time_saving: "Time saved",
  effort_saving: "Less effort",
  identity: "Identity",
  status: "Status",
  novelty: "Novelty",
  risk_reversal: "Low risk",
  social_proof: "Social proof",
  authority: "Authority",
  objection: "Objection",
  cost_value: "Value",
  offer: "Offer",
  comparison: "Comparison",
  mechanism: "How it works",
  // Retired, and still stored on cohorts built before 2026-09-08.
  desire: "Desire",
};

/**
 * A stored angle_id back into words: `agency_level_output` → "Agency level output".
 *
 * ⚠️ For names that leave Blot. An ad built before angles carried a motivation
 * reaches the push with only its slug, and an internal id is not a name.
 * Capped because Ads Manager truncates and a name nobody can read defeats the point.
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

/** The angle token: its motivation, else its own words when it has none. */
export function angleDirectionLabel(angle) {
  const strategy = clean(angle?.angle_strategy);
  if (ANGLE_LABELS[strategy]) return ANGLE_LABELS[strategy];
  return angleLabelFromId(clean(angle?.label) || clean(angle?.framework), { maxLength: 40 });
}

/**
 * MM-DD-YYYY in the given IANA zone (the runtime's own when absent). The server
 * runs in UTC, so push passes the owner's zone or an evening launch is named for
 * tomorrow. A zone the runtime rejects falls back rather than failing a launch.
 */
export function formatNameDate(date = new Date(), timeZone = null) {
  const opts = { month: "2-digit", day: "2-digit", year: "numeric" };
  const valid = Number.isNaN(new Date(date).getTime()) ? new Date() : date;
  try {
    return formatDate(valid, timeZone, opts).replaceAll("/", "-");
  } catch {
    return formatDate(valid, null, opts).replaceAll("/", "-");
  }
}

/**
 * Every ad's name at once, with collisions broken.
 *
 * ⚠️ A NAME BUILT FROM ONE AD CANNOT KNOW IT IS A DUPLICATE. Angle, format and
 * launch date are all shared inside an angle, and Blot runs several ads per
 * angle — so on a 6-ad, 3-angle plan `buildAdName` alone produces every name
 * twice. Meta accepts duplicate ad names, which is exactly why nothing catches
 * it: the owner just gets two identical rows in Ads Manager.
 *
 * So uniqueness is decided over the SET. A name that appears once is left
 * exactly as it was — most angles hold one ad, and a trailing "| 1" on every ad
 * in the account would be noise for the common case. Names that repeat get an
 * ordinal in the order the ads are indexed, which is stable because ad_index is.
 *
 * An owner's `name_override` is never touched, numbered, or counted as a clash:
 * they typed it, and two ads with the same chosen name is their call to make.
 *
 * @returns {Map<number, string>} ad_index → name
 */
export function buildAdNames(creatives, opts = {}) {
  const rows = (Array.isArray(creatives) ? creatives : [])
    .slice()
    .sort((a, b) => (a?.ad_index ?? 0) - (b?.ad_index ?? 0))
    .map((c) => ({
      adIndex: c?.ad_index ?? 0,
      name: buildAdName(c, opts),
      overridden: Boolean(clean(c?.name_override)),
    }));

  const counts = new Map();
  for (const r of rows) {
    if (!r.overridden) counts.set(r.name, (counts.get(r.name) || 0) + 1);
  }

  const seen = new Map();
  const out = new Map();
  for (const r of rows) {
    if (r.overridden || (counts.get(r.name) || 0) < 2) {
      out.set(r.adIndex, r.name);
      continue;
    }
    const n = (seen.get(r.name) || 0) + 1;
    seen.set(r.name, n);
    out.set(r.adIndex, join([r.name, String(n)]));
  }
  return out;
}

/**
 * {Angle} | {Format} | {Launch date} — override wins.
 *
 * The date is the day the ad goes to Meta: the plan's recorded launch once it has
 * one, else `date`, else today, which is the date it gets if launched now.
 */
export function buildAdName(creative, { fallbackIndex, planData = null, date = null, timeZone = null } = {}) {
  const override = clean(creative?.name_override);
  if (override) return override;
  const angle = angleDirectionLabel(creative?.angle);
  // With no angle the box is empty (nothing built yet), so fall back to the
  // ordinal until it's built.
  if (angle) {
    const launched = planData?.game_plan?.launch_date || date || new Date();
    return join([angle, formatLabel(creative), formatNameDate(launched, timeZone)]);
  }
  const n = Number.isInteger(fallbackIndex) ? fallbackIndex : creative?.ad_index;
  return `Ad ${(Number.isInteger(n) ? n : 0) + 1}`;
}
