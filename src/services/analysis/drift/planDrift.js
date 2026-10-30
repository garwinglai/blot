/**
 * What changed in Ads Manager that Blot has not already written down.
 *
 * ## Why this is a ledger read and not a comparison
 *
 * Budget converges: Blot finds the live number, writes it into the plan, and the next
 * analysis sees no difference. It silences itself.
 *
 * The fields here deliberately do NOT converge. `plan_data` is the record of what the
 * owner INTENDED, and the gap between intent and reality is the thing a media buyer is
 * paid to notice, so overwriting it would destroy the only evidence anything moved.
 * Which means a plain "live differs from plan" test is true forever, and a daily agent
 * would write the same row every morning until the change history is thirty identical
 * lines and no use to anyone.
 *
 * ⚠️ SO THE BASELINE IS THE LAST THING BLOT SAW, NOT THE PLAN. The audit log already
 * is the ledger: every drift entry carries the value it moved `to`, so the most recent
 * one for a field is what Blot last believed was running. The plan is only the
 * baseline until the first entry exists.
 *
 *   analysis 1   plan Highest volume, live Cost goal, none seen → record
 *   analysis 2   live Cost goal, last seen Cost goal            → silent
 *   analysis 3   live Bid cap, last seen Cost goal              → record
 *   analysis 4   live Highest volume again, last seen Bid cap   → record, "put back"
 *
 * That last line falls out for free and is worth having.
 *
 * ⚠️ A FIRST SIGHTING IS A BASELINE, NOT A CHANGE. With nothing planned and nothing recorded (every
 * field on a campaign built outside Blot, whose plan holds no settings), the live value is written
 * down silently as `drift_baseline`, so the NEXT read has a before. Without it an outside campaign
 * never had a baseline and no change to it was ever noticed.
 *
 * ⚠️ BLOT'S OWN CHANGES ARE NOT ADS MANAGER'S. Blot executes ad set edits (placements, audience,
 * age), campaign edits and new ad sets itself. The execute route logs those with `by: "blot"`; a
 * field that moved after one of them is re-baselined silently instead of reported as someone in
 * Ads Manager changing it, which accused the owner of Blot's own work.
 *
 * ⚠️ A NULL LIVE VALUE IS NOT A CHANGE. Meta reports no campaign-level bid strategy on
 * an ABO campaign and none on an ad set under CBO, because it lives at the other
 * grain. Reading that as "changed to nothing" would cry wolf on every run, on the one
 * surface whose whole worth is that it never does.
 *
 * Pure. The writing lives in recordDrift.js.
 */

import { planCampaignBidStrategy, planAdSetBidStrategy, labelBidStrategy } from "@/lib/ads/plan/planBidStrategy";
import { getAdSetsFromPlan } from "@/lib/ads/draft/getCampaignsFromPlan";
import {
  planPlacementMode, planAudienceMode, livePlacementMode, liveAudienceMode,
  planAgeBand, liveAgeBand, labelPlacementMode, ADVANTAGE,
} from "@/lib/ads/plan/planTargeting";

/** Entries this module writes and reads back. */
export const DRIFT_ACTION = "drift_detected";
/** A value Blot observed without it being news (first sighting, or Blot's own change). Silent. */
export const DRIFT_BASELINE = "drift_baseline";

/**
 * The executed actions (execute route, `by: "blot"`) that can move each watched field. An ad set
 * count moves when Blot adds or archives an ad set, whichever entity the entry names.
 */
const BLOT_EDITS = {
  bid_strategy: new Set(["edit_campaign", "edit_adset"]),
  placement_mode: new Set(["edit_adset"]),
  audience_mode: new Set(["edit_adset"]),
  age_band: new Set(["edit_adset"]),
  ad_set_count: new Set(["add_adset_with_creative", "archive"]),
};
const ANY_ENTITY = new Set(["ad_set_count"]);

/** What each field is called when the analyzer is told about it. */
const FIELD_LABELS = {
  bid_strategy: "Bid strategy",
  placement_mode: "Placements",
  audience_mode: "Advantage+ audience",
  age_band: "Age range",
  ad_set_count: "Number of ad sets",
  unrecognized_ads: "Ads Blot did not create",
};

/**
 * ⚠️ LABELS ARE DERIVED ON READ, NEVER STORED. Meta renamed its bid strategies once
 * already, and a label frozen into an audit entry would keep telling the owner
 * "Lowest cost" forever while their Ads Manager said "Highest volume".
 */
function valueLabel(field, value) {
  if (field === "bid_strategy") return labelBidStrategy(value);
  if (field === "placement_mode") return labelPlacementMode(value);
  if (field === "audience_mode") return value === ADVANTAGE ? "on" : "off";
  return value;
}

/**
 * Recent changes made outside Blot, for the analysis to reason with.
 *
 * ⚠️ READS THE LOG, NOT JUST THIS RUN'S FINDINGS. The run that DETECTS a change is
 * rarely the run where its effect shows: the bid strategy moves on Monday, the cost
 * per result answers on Wednesday. Passing only what was found today would hand the
 * analyzer the news on the one morning the numbers cannot yet speak to it, and then
 * never again.
 *
 * ⚠️ `noticed_days_ago`, NOT `changed_days_ago`. Blot knows when it LOOKED, not when
 * the owner clicked. For a daily agent those are close. For a monthly one they are a
 * month apart, and saying "you changed this 3 days ago" would be an invention.
 */
export function recentDrift(auditLog, { now = Date.now(), days = 30 } = {}) {
  const cutoff = now - days * 86400000;
  return (Array.isArray(auditLog) ? auditLog : [])
    .filter((e) => e?.action === DRIFT_ACTION && e.field)
    .filter((e) => {
      const at = e.timestamp ? new Date(e.timestamp).getTime() : NaN;
      return Number.isNaN(at) ? false : at >= cutoff;
    })
    .map((e) => ({
      what: FIELD_LABELS[e.field] || e.field,
      where: e.entity_type === "adset"
        ? `ad set ${e.entity_name ? `"${e.entity_name}"` : e.entity_id}`
        : "the campaign",
      from: valueLabel(e.field, e.from),
      to: valueLabel(e.field, e.to),
      noticed_days_ago: Math.max(0, Math.floor((now - new Date(e.timestamp).getTime()) / 86400000)),
    }))
    .sort((a, b) => a.noticed_days_ago - b.noticed_days_ago);
}

/**
 * What Blot last saw for one field on one entity, or null if it has never recorded it.
 *
 * Scans backwards because the log is append-only and the newest entry wins.
 */
export function lastObservedValue(auditLog, field, entityId = null) {
  return lastObservation(auditLog, field, entityId)?.value ?? null;
}

/** The newest drift or baseline entry for one field on one entity: its value and when. */
function lastObservation(auditLog, field, entityId = null) {
  const log = Array.isArray(auditLog) ? auditLog : [];
  for (let i = log.length - 1; i >= 0; i -= 1) {
    const e = log[i];
    if ((e?.action !== DRIFT_ACTION && e?.action !== DRIFT_BASELINE) || e.field !== field) continue;
    // Six ad sets share a field name, so the entity is part of the key.
    if ((e.entity_id || null) !== (entityId || null)) continue;
    return { value: e.to ?? null, at: timeOf(e) };
  }
  return null;
}

const timeOf = (e) => {
  const t = e?.timestamp ? new Date(e.timestamp).getTime() : NaN;
  return Number.isNaN(t) ? null : t;
};

/** Did Blot itself execute something that moves this field since `sinceMs` (null = ever)? */
export function blotChangedSince(auditLog, field, entityId, sinceMs = null) {
  const actions = BLOT_EDITS[field];
  if (!actions) return false;
  return (Array.isArray(auditLog) ? auditLog : []).some((e) =>
    e?.by === "blot" && actions.has(e.action)
    && (ANY_ENTITY.has(field) || (e.entity_id || null) === (entityId || null))
    && (sinceMs == null || (timeOf(e) ?? 0) > sinceMs));
}

/**
 * Mirrors the slice in fetchFreshData's `summarizeAdSets`. A campaign at the cap is not counted
 * at all, because the number Meta reported would be the cap rather than a count.
 */
const AD_SET_SUMMARY_CAP = 10;

/** Counts travel through the ledger as strings, so a real count of 0 is still a value. */
const countLabel = (n) => (Number.isFinite(n) && n > 0 ? String(n) : null);

/** How many ad sets Meta reports, or null when the summary was capped. */
const liveAdSetCount = (adSetSummaries) =>
  (Array.isArray(adSetSummaries) && adSetSummaries.length < AD_SET_SUMMARY_CAP
    ? countLabel(adSetSummaries.length)
    : null);

/**
 * How many ad sets Blot actually created.
 *
 * ⚠️ PUSHED, NOT PLANNED. `getAdSetsFromPlan` returns everything the plan lists, and a plan can
 * list ad sets that were never pushed — an edited plan keeps its drafts alongside the live ones.
 * Counting those would report drift on every campaign whose plan was revised after launch and
 * blame the owner for ad sets that only ever existed in Blot. `meta_adset_id` is how the rest of
 * the plan layer already tells the two apart, and 0 pushed means no promise to have broken.
 */
const pushedAdSetCount = (planData) =>
  countLabel(getAdSetsFromPlan(planData).filter((a) => a?.meta_adset_id).length);

/** Mirrors the slice in fetchFreshData's `summarizeAds`. */
const AD_SUMMARY_CAP = 15;

/**
 * How many ads are running that Blot has no record of building.
 *
 * ⚠️ THE ONE CREATIVE SIGNAL THAT IS SAFE TO ATTRIBUTE. A count of ACTIVE ads is not: Blot pauses
 * ads itself as routine advice (`kill_ad`), so a drop would be Blot's own work reported back as
 * the owner's. This counts every ad Meta returns regardless of status, and `AD_READ_STATUSES`
 * admits every paused variant while excluding archived and deleted — so pausing moves nothing
 * here, and no Blot action can, because pause, resume, budget and ad-set edits are the only four
 * things Blot executes. An ad appearing that Blot never built really did come from Ads Manager.
 *
 * ⚠️ `knownAdIds` IS EVERY AD BLOT PUSHED FOR THIS PLAN, not every live ad it recognises, and the
 * difference is the whole reason this works. Empty means Blot pushed nothing here — an imported
 * campaign, which has no record to be missing from and must stay silent. A NON-empty set none of
 * whose ids are live means Blot's ads were deleted and replaced, which is the most complete drift
 * there is, and a live-scoped lookup could not tell it apart from the imported case.
 *
 * Null at the summary cap for the same reason as the ad-set count.
 *
 * Rendered as a string INCLUDING "0", so that "none, as planned" is a value the ledger can hold
 * and compare — `countLabel` drops a zero, and here zero is the whole baseline.
 */
function unrecognizedAdCount(adSummaries, knownAdIds) {
  if (!Array.isArray(adSummaries) || !adSummaries.length) return null;
  if (adSummaries.length >= AD_SUMMARY_CAP) return null;
  const known = knownAdIds instanceof Set ? knownAdIds : new Set(knownAdIds || []);
  if (!known.size) return null;
  const ids = adSummaries.map((a) => a?.id).filter(Boolean);
  if (ids.length !== adSummaries.length) return null; // an unidentified ad cannot be judged either way
  return String(ids.filter((id) => !known.has(id)).length);
}

/**
 * @param {object} args
 * @param {object} args.planData
 * @param {Array} args.auditLog
 * @param {string} args.metaCampaignId
 * @param {object|null} args.campaignDetail - fresh.campaignDetail
 * @param {Array|null} args.adSetSummaries - fresh.adSetSummaries
 * @returns {Array<{kind, field, entityType, entityId, entityName, from, to, reason}>} `kind` is
 *   "drift" (a change made outside Blot, recorded and reported) or "baseline" (written down
 *   silently: a first sighting, or a value Blot's own executed change produced)
 */
export function detectDrift({ planData, auditLog, metaCampaignId, campaignDetail, adSetSummaries, adSummaries = null, knownAdIds = null }) {
  if (!planData || !metaCampaignId) return [];
  const drifts = [];

  // Campaign grain (CBO). Meta reports null here for an ABO campaign.
  consider(drifts, {
    field: "bid_strategy",
    entityType: "campaign",
    entityId: metaCampaignId,
    entityName: null,
    live: campaignDetail?.bidStrategy || null,
    planned: planCampaignBidStrategy(planData),
    auditLog,
  });

  /**
   * ⚠️ HOW MANY AD SETS ARE RUNNING, BECAUSE THE PLAN'S PROMISE IS A COMPARISON. A plan says
   * "two angles side by side on the same budget, we keep whichever is cheaper". Add a third ad
   * set in Ads Manager, or delete one, and that is no longer the test — but Blot would go on
   * reading the results as the head-to-head it planned and naming a winner of a race that did
   * not happen.
   *
   * ⚠️ SAFE TO ATTRIBUTE TO ADS MANAGER, unlike an ad count. Blot pauses and kills ADS as
   * routine advice, so a change in the number of live ads is as likely to be Blot's own work as
   * the owner's. It does not add or remove AD SETS — `test_new_audience` is advice, not an
   * executable move — so a change here really did come from outside.
   */
  consider(drifts, {
    field: "ad_set_count",
    entityType: "campaign",
    entityId: metaCampaignId,
    entityName: null,
    live: liveAdSetCount(adSetSummaries),
    planned: pushedAdSetCount(planData),
    auditLog,
  });

  consider(drifts, {
    field: "unrecognized_ads",
    entityType: "campaign",
    entityId: metaCampaignId,
    entityName: null,
    live: unrecognizedAdCount(adSummaries, knownAdIds),
    // The plan's promise is that every ad running is one Blot built and can reason about.
    planned: "0",
    auditLog,
  });

  for (const as of adSetSummaries || []) {
    const id = as?.id ? String(as.id) : null;
    if (!id) continue;
    const at = { entityType: "adset", entityId: id, entityName: as.name || null, auditLog };

    // Bid strategy at ad set grain (ABO). Null on every ad set of a CBO campaign.
    consider(drifts, {
      ...at,
      field: "bid_strategy",
      live: as.bidStrategy || null,
      planned: planAdSetBidStrategy(planData, id),
    });

    // Both of these are Meta "significant edits" that restart the ad set's learning
    // phase, which is the whole reason they are worth reporting: a change here is the
    // likeliest explanation for a cost cliff the numbers alone cannot account for.
    consider(drifts, {
      ...at,
      field: "placement_mode",
      live: livePlacementMode(as.placements),
      planned: planPlacementMode(planData, id),
    });
    consider(drifts, {
      ...at,
      field: "audience_mode",
      live: liveAudienceMode(as.audience),
      planned: planAudienceMode(planData, id),
    });

    // ⚠️ THE AGE BAND, NOT THE WHOLE TARGETING SENTENCE. Geo is the obvious thing to watch and
    // the one that cannot be compared honestly: the plan stores country CODES ("US") while Meta
    // answers with display NAMES ("United States"), so a string comparison would report a
    // change on every campaign forever. Age is stored as numbers on both sides and narrowing it
    // materially changes who is reached, which is the signal worth having.
    consider(drifts, {
      ...at,
      field: "age_band",
      live: liveAgeBand(as.ageRange),
      planned: planAgeBand(planData, id),
    });
  }

  return drifts;
}

/** One field on one entity: has it moved since Blot last looked. */
function consider(out, { field, entityType, entityId, entityName, live, planned, auditLog }) {
  if (!live) return;
  const seen = lastObservation(auditLog, field, entityId);
  const baseline = seen?.value ?? planned;
  const quiet = { kind: "baseline", field, entityType, entityId, entityName, from: baseline || null, to: live, reason: null };
  // Nothing planned and nothing recorded: no "before" to have moved from, so this reading becomes
  // the before. The first analysis of an imported campaign is not a change.
  if (!baseline) { out.push(quiet); return; }
  if (baseline === live) return;
  // Blot moved it (an executed edit since it last looked): its own work, not news.
  if (blotChangedSince(auditLog, field, entityId, seen?.at ?? null)) { out.push(quiet); return; }
  out.push({
    kind: "drift",
    field,
    entityType,
    entityId,
    entityName,
    from: baseline,
    to: live,
    reason: reasonFor({ field, entityType, entityName, from: baseline, to: live }),
  });
}

// Meta calls a placement or audience change a "significant edit", and the ad set
// re-enters learning. Saying so is the point: it dates the disruption for the owner.
const RESTARTS_LEARNING = "A change like this restarts the ad set's learning phase.";

function reasonFor({ field, entityType, entityName, from, to }) {
  const where = entityType === "adset" && entityName ? ` on ad set "${entityName}"` : "";

  if (field === "bid_strategy") {
    return `Bid strategy${where} changed in Ads Manager from ${labelBidStrategy(from)} to ${labelBidStrategy(to)}. `
      + "Blot has left the plan as it was, so you can see what was intended.";
  }
  if (field === "placement_mode") {
    return `Placements${where} changed in Ads Manager from ${labelPlacementMode(from)} to ${labelPlacementMode(to)}. `
      + RESTARTS_LEARNING;
  }
  if (field === "audience_mode") {
    const verb = to === ADVANTAGE ? "turned on" : "turned off";
    return `Advantage+ audience${where} was ${verb} in Ads Manager. ${RESTARTS_LEARNING}`;
  }
  if (field === "ad_set_count") {
    const more = Number(to) > Number(from);
    return `The campaign now has ${to} ad ${Number(to) === 1 ? "set" : "sets"} rather than ${from}, `
      + `${more ? "added" : "removed"} in Ads Manager. `
      + "Blot judges the plan as a comparison between them, so read any head-to-head with that in mind.";
  }
  if (field === "unrecognized_ads") {
    const n = Number(to);
    if (!n) return `The ${from === "1" ? "ad" : "ads"} running that Blot had no record of ${from === "1" ? "is" : "are"} gone.`;
    return `${n} ${n === 1 ? "ad is" : "ads are"} running that Blot did not build, so ${n === 1 ? "it was" : "they were"} `
      + "created in Ads Manager. Blot has no angle or hypothesis for them, so it cannot say what "
      + `${n === 1 ? "that ad is" : "those ads are"} testing — only how ${n === 1 ? "it" : "they"} performed.`;
  }
  if (field === "age_band") {
    // Said in terms of reach rather than settings, because that is what actually moved: a
    // narrower band raises the price of being seen, which shows up as a CPM the numbers alone
    // cannot explain.
    return `Age${where} changed in Ads Manager from ${from} to ${to}. `
      + "That changes who Blot is buying, so expect the cost to reach them to move with it.";
  }
  return `${field} changed in Ads Manager from ${from} to ${to}.`;
}
