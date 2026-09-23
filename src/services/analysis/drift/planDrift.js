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
 * ⚠️ A NULL LIVE VALUE IS NOT A CHANGE. Meta reports no campaign-level bid strategy on
 * an ABO campaign and none on an ad set under CBO, because it lives at the other
 * grain. Reading that as "changed to nothing" would cry wolf on every run, on the one
 * surface whose whole worth is that it never does.
 *
 * Pure. The writing lives in recordDrift.js.
 */

import { planCampaignBidStrategy, planAdSetBidStrategy, labelBidStrategy } from "@/lib/ads/plan/planBidStrategy";
import {
  planPlacementMode, planAudienceMode, livePlacementMode, liveAudienceMode,
  planAgeBand, liveAgeBand, labelPlacementMode, ADVANTAGE,
} from "@/lib/ads/plan/planTargeting";

/** Entries this module writes and reads back. */
export const DRIFT_ACTION = "drift_detected";

/** What each field is called when the analyzer is told about it. */
const FIELD_LABELS = {
  bid_strategy: "Bid strategy",
  placement_mode: "Placements",
  audience_mode: "Advantage+ audience",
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
  const log = Array.isArray(auditLog) ? auditLog : [];
  for (let i = log.length - 1; i >= 0; i -= 1) {
    const e = log[i];
    if (e?.action !== DRIFT_ACTION || e.field !== field) continue;
    // Six ad sets share a field name, so the entity is part of the key.
    if ((e.entity_id || null) !== (entityId || null)) continue;
    return e.to ?? null;
  }
  return null;
}

/**
 * @param {object} args
 * @param {object} args.planData
 * @param {Array} args.auditLog
 * @param {string} args.metaCampaignId
 * @param {object|null} args.campaignDetail - fresh.campaignDetail
 * @param {Array|null} args.adSetSummaries - fresh.adSetSummaries
 * @returns {Array<{field, entityType, entityId, entityName, from, to, reason}>}
 */
export function detectDrift({ planData, auditLog, metaCampaignId, campaignDetail, adSetSummaries }) {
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
  const baseline = lastObservedValue(auditLog, field, entityId) ?? planned;
  // Nothing planned and nothing recorded means there is no "before" to have moved
  // from. The first analysis of an imported campaign is not a change.
  if (!baseline || baseline === live) return;
  out.push({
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
  if (field === "age_band") {
    // Said in terms of reach rather than settings, because that is what actually moved: a
    // narrower band raises the price of being seen, which shows up as a CPM the numbers alone
    // cannot explain.
    return `Age${where} changed in Ads Manager from ${from} to ${to}. `
      + "That changes who Blot is buying, so expect the cost to reach them to move with it.";
  }
  return `${field} changed in Ads Manager from ${from} to ${to}.`;
}
