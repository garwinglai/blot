/**
 * completeness — the ONE answer to "what is still missing from this draft?"
 *
 * Three surfaces ask that question and they must never disagree:
 *   1. the builder's nav tree (which folder shows a ⚠)
 *   2. the builder's footer (is "Review" clickable)
 *   3. the chat prompt (what Blot tells the owner is left)
 *
 * ⚠️ THEY USED TO BE THREE SEPARATE READS. `isPlanComplete` and
 * `areAdSetsComplete` lived inline in CampaignDetailContent, the per-ad check
 * lived in CreativeNavList, and the launch gate read a fourth thing. A footer
 * that says "done" over a page showing an unchecked row teaches the owner to
 * stop trusting the footer, and that is exactly what a manual builder cannot
 * afford — it is the only thing telling them what is left.
 *
 * Pure — no IO, no React. Everything is derived from plan_data + the cohort's
 * creatives, using the same readers the editors write through.
 */

import { getAdSets, getAdSetDestination, getCreativeAdSetIndex, adSetInheritsCreativePool } from "./adSetAccessors";
import { optimizationEventOptions } from "./resolveOptimization";
import { buildAdSetName, buildAdName } from "./naming";
import { normalizeToBlotObjective } from "@/lib/ads/business/objectiveMapping";
import { isRowFilled } from "@/lib/ads/cohortDraft/cohortDraftShape";
import { adNeedsPageLink, adPageLink } from "./pageLinkRule";
import { effectiveAdSetSchedule } from "./scheduleSummary";

// Per-ad required rows, with the words the owner sees on the page. Mirrors
// REQUIRED_FOR_COMPLETE in cohortDraftShape. The link is not one of them because
// whether it is required depends on the objective (pageLinkRule), so it is
// checked below.
const AD_ROWS = [
  { key: "angle", label: "Angle" },
  { key: "asset", label: "Media" },
  { key: "copy", label: "Ad copy" },
  { key: "cta", label: "Call to action" },
];

/** A budget the campaign can actually run on, daily or lifetime. */
function hasBudget(planData) {
  const isLifetime = planData?.budget_period === "lifetime" || planData?.budget_period === "total";
  const cents = isLifetime
    ? (planData?.lifetime_budget_cents ?? planData?.budget_cents)
    : (planData?.daily_budget_cents ?? planData?.budget_cents);
  return Number(cents || 0) > 0;
}

/**
 * Who holds the money. ABO (ad-set budgets) means every ad set needs its own
 * non-zero amount before Meta will take the campaign — see hasAdSetBudget.
 */
function isAdSetBudgeted(planData) {
  return (planData?.campaigns?.[0]?.budget_level || planData?.budget_level) === "adset";
}

/**
 * ⚠️ AN ABO AD SET WITHOUT AN AMOUNT IS A LAUNCH FAILURE, NOT A BLANK FIELD.
 * Meta requires daily_budget or lifetime_budget above zero on an ad set the
 * campaign is not paying for, and push only finds out AFTER it has created the
 * campaign object. The split percentage is not an answer: it is a share of a
 * campaign budget that ABO does not have.
 */
function hasAdSetBudget(adSet) {
  return Number(adSet?.budget_cents || 0) > 0;
}

/**
 * A real schedule. No start date is the COMMON complete case — campaigns push
 * to Meta paused and begin when the owner activates them — so a duration alone
 * counts. Mirrors formatSchedule's "—" condition without importing the editor.
 *
 * ⚠️ IT TAKES A SCHEDULE, NOT A PLAN, BECAUSE THE FLIGHT IS AN AD SET FIELD NOW. Meta keeps
 * start and end on the ad set and derives the campaign's copy from them (see
 * lib/ads/plan/scheduleSummary), so the thing that can be incomplete is an AD SET. Asking
 * for it on the campaign left a "Needs your input" mark on a row that had become a read-only
 * rollup — a flag in the nav tree pointing at a page with nothing to fix.
 */
function hasSchedule(schedule) {
  const s = schedule || {};
  if (typeof s.start_date === "string" && s.start_date.trim()) return true;
  return Number(s.duration_days || 0) > 0;
}

/**
 * Geo actually stored on the ad set.
 *
 * ⚠️ NOT pickCurrentCountry — that falls back to "US" so a display row always
 * has something to render, which meant the old region check could never fail.
 * A manual draft where nobody has chosen a country must read as missing, not as
 * silently targeting the United States.
 */
function hasGeo(adSet) {
  // `targeting_core` is the builders' input key and `targeting` is what the
  // editors write; buildAdSet spreads one into the other, but older plans carry
  // both shapes. naming.js reads them the same defensive way — keep in step.
  const t = adSet?.targeting_core || adSet?.targeting || {};
  const geo = t.geo_locations || t;
  return Boolean(
    geo.countries?.length
    || geo.regions?.length
    || geo.cities?.length
    || geo.custom_locations?.length
    || geo.local_address
    || t.local_address,
  );
}

/**
 * Whether SOMEONE ACTUALLY CHOSE where this ad set's leads land.
 *
 * ⚠️ NOT getAdSetDestination — that resolves a value for every ad set, falling
 * through to INSTANT_FORM so a display row always has something to render. On a
 * Blot-built plan the choice was made upstream, so the fallback is harmless; on
 * a manual draft it silently answers a question the owner was never asked, and
 * an in-ad form with no privacy policy fails at push. Only explicit signals
 * count here.
 */
function hasExplicitDestination(adSet) {
  if (adSet?.conversion_location === "WEBSITE" || adSet?.conversion_location === "INSTANT_FORM") return true;
  const goal = adSet?.optimization_goal;
  if (goal === "LEAD_GENERATION" || goal === "QUALITY_LEAD" || goal === "OFFSITE_CONVERSIONS") return true;
  const promoted = adSet?.promoted_object || {};
  return Boolean(promoted.pixel_id || promoted.page_id);
}

/** Meta mandates a privacy policy URL on any Instant Form before it can run. */
function leadFormReady(creative, planFormSpec) {
  const spec = creative?.lead_form_spec || planFormSpec;
  const url = spec?.privacy_policy_url || spec?.privacyPolicyUrl;
  return typeof url === "string" && url.trim().length > 0;
}

/**
 * What the CAMPAIGN object itself is still missing.
 *
 * ⚠️ EXPORTED SO THE SETTINGS PAGE MARKS THE SAME FIELDS THE NAV TREE FLAGS.
 * A page that decides for itself which of its fields look unfinished is a fourth
 * answer to the question this module exists to answer once — and the moment it
 * disagrees with the footer, the owner stops trusting both.
 */
export function missingForCampaign(planData) {
  const objective = planData?.campaigns?.[0]?.objective || planData?.objective || null;
  const missing = [];
  if (!objective) missing.push({ key: "objective", label: "Objective" });
  if (!hasBudget(planData)) missing.push({ key: "budget", label: "Budget" });
  return missing;
}

/**
 * What ONE ad is still missing. `needsLeadForm` is the ad set's answer, not the
 * ad's — one campaign can mix an Instant Form set with a website set.
 */
export function missingForAd(creative, planData, { needsLeadForm = false, planFormSpec = null } = {}) {
  const missing = AD_ROWS.filter((r) => !isRowFilled(creative, r.key)).map((r) => ({ ...r }));
  if (adNeedsPageLink(planData, creative) && !adPageLink(creative)) {
    missing.push({ key: "landing_url", label: "Destination" });
  }
  if (needsLeadForm && !leadFormReady(creative, planFormSpec)) {
    missing.push({ key: "lead_form", label: "Instant Form privacy policy" });
  }
  return missing;
}

/**
 * @param {Object} args
 * @param {Object} args.planData
 * @param {Array}  [args.creatives] — cohort_drafts.creatives
 * @returns {{
 *   campaign: { missing: Array<{key,label}> },
 *   adSets: Array<{ index, name, missing: Array<{key,label}> }>,
 *   ads: Array<{ adIndex, adSetIndex, name, missing: Array<{key,label}> }>,
 *   ok: boolean,
 * }}
 */
export function buildCompleteness({ planData, creatives = [] } = {}) {
  const empty = { campaign: { missing: [] }, adSets: [], ads: [], ok: false };
  if (!planData) return empty;

  const campaign = planData.campaigns?.[0] || null;
  const objective = campaign?.objective || planData.objective || null;
  const isLeads = normalizeToBlotObjective(objective) === "LEADS";
  const list = Array.isArray(creatives) ? creatives : [];

  // ── Campaign ──────────────────────────────────────────────────────────
  const campaignMissing = missingForCampaign(planData);

  // ── Ads ───────────────────────────────────────────────────────────────
  // Computed before ad sets, because "this set has no finished ad" is one of
  // the ways an ad set is incomplete.
  const rawAdSets = getAdSets(planData);
  const planFormSpec = planData.lead_form_spec || null;
  // Destination is per ad set in Meta — one campaign can mix an Instant Form
  // set with a website set — so whether an ad needs a form is answered by the
  // set it belongs to, not by the campaign.
  const formRequiredBySet = rawAdSets.map(
    (a) => isLeads && getAdSetDestination(planData, a) === "INSTANT_FORM",
  );

  const ads = list
    .slice()
    .sort((a, b) => (a.ad_index ?? 0) - (b.ad_index ?? 0))
    .map((c) => {
      const adSetIndex = getCreativeAdSetIndex(c, planData);
      const missing = missingForAd(c, planData, {
        needsLeadForm: formRequiredBySet[adSetIndex],
        planFormSpec,
      });
      return {
        adIndex: c.ad_index ?? 0,
        adSetIndex,
        name: buildAdName(c, { planData }),
        missing,
      };
    });

  const completeAdsByAdSet = new Map();
  for (const ad of ads) {
    if (ad.missing.length === 0) {
      completeAdsByAdSet.set(ad.adSetIndex, (completeAdsByAdSet.get(ad.adSetIndex) || 0) + 1);
    }
  }

  // ── Ad sets ───────────────────────────────────────────────────────────
  // The conversion event is only a decision where the objective has more than
  // one legal event. Where Meta allows exactly one, asking is theatre.
  const eventIsAChoice = optimizationEventOptions(objective).length > 1;

  const abo = isAdSetBudgeted(planData);

  const adSets = rawAdSets.map((adSet, index) => {
    const missing = [];
    if (abo && !hasAdSetBudget(adSet)) missing.push({ key: "budget", label: "Budget" });
    // The flight lives here now, and an ad set with none of its own runs the plan's — so
    // this only fires on a draft where nobody has set dates anywhere.
    if (!hasSchedule(effectiveAdSetSchedule(planData, adSet))) {
      missing.push({ key: "schedule", label: "Schedule" });
    }
    if (!hasGeo(adSet)) missing.push({ key: "geo", label: "Region" });
    if (eventIsAChoice && !(adSet?.optimization_event || planData.optimization_event)) {
      missing.push({ key: "optimization_event", label: "Conversion event" });
    }
    if (isLeads && !hasExplicitDestination(adSet)) {
      missing.push({ key: "destination", label: "Destination" });
    }
    // A retention set reuses the prospecting pool, so it is covered without
    // ads of its own. Every other set needs at least one finished ad — Meta
    // rejects an empty ad set outright.
    if (!adSetInheritsCreativePool(adSet) && !(completeAdsByAdSet.get(index) > 0)) {
      missing.push({ key: "ads", label: "At least one finished ad" });
    }
    return { index, name: buildAdSetName(adSet, { planData }), missing };
  });

  const ok =
    campaignMissing.length === 0
    && adSets.length > 0
    && adSets.every((a) => a.missing.length === 0)
    && ads.every((a) => a.missing.length === 0);

  return { campaign: { missing: campaignMissing }, adSets, ads, ok };
}

/**
 * The same result as one plain-language line per gap, for the chat prompt.
 *
 * This is what turns "Blot knows the plan" into "Blot knows what is left" —
 * without it the model has the whole structure in front of it and still has to
 * infer which blanks matter, which is where it starts guessing settings.
 *
 * @returns {string[]} e.g. ["Campaign: Schedule", "Ad set 2 (Broad | US): Conversion event"]
 */
export function describeMissing(completeness) {
  if (!completeness) return [];
  const out = [];
  const names = (arr) => arr.map((m) => m.label).join(", ");

  if (completeness.campaign.missing.length) {
    out.push(`Campaign: ${names(completeness.campaign.missing)}`);
  }
  for (const a of completeness.adSets) {
    if (a.missing.length) out.push(`Ad set ${a.index + 1} (${a.name}): ${names(a.missing)}`);
  }
  for (const a of completeness.ads) {
    if (a.missing.length) out.push(`Ad ${a.adIndex + 1} (${a.name}): ${names(a.missing)}`);
  }
  return out;
}
