/**
 * Ad set settings changed on an ad set that is already delivering.
 *
 * ⚠️ TARGETING IS READ, MERGED, VALIDATED, WRITTEN AND READ BACK — IN THAT ORDER, EVERY TIME.
 * Meta replaces the whole targeting spec on an update, so an edit that does not start from
 * the live spec silently drops the locations, the exclusions or the placements it did not
 * mention. The merge itself is pure and tested (lib/ads/meta/liveTargetingEdit); this file is
 * the IO around it.
 *
 * ⚠️ VALIDATE FIRST, BECAUSE THE OWNER APPROVES BEFORE THE API DOES. Meta's validate_only
 * mode checks a spec without applying it, which turns "Meta rejected that" from something
 * that happens after the change into something that happens instead of it.
 *
 * ⚠️ WHAT IS NOT HERE IS NOT AN OVERSIGHT. The conversion event, the pixel, the conversion
 * location, the attribution window and the billing event are immutable on a published ad set
 * (the event returns error 3260011, verified live). lib/ads/meta/liveEditability is the table
 * the form reads, so those never reach this file.
 */

import { updateAdSet } from "@/services/meta/adsets/write";
import { getAdSet } from "@/services/meta/adsets/read";
import { resolveUsStateRegionKeys } from "@/services/meta/geo/resolveRegionKeys";
import { applyTargetingEdit } from "@/lib/ads/meta/liveTargetingEdit";
import { intentToPlanGeo } from "@/lib/ads/plan/planEditTransforms";
import { createBudgetSchedules } from "@/services/meta/budgetSchedules";
import { normalizeBudgetSchedules } from "@/lib/ads/plan/budgetSchedules";

const TARGETING_EDITS = new Set(["audience", "geo", "interests", "custom_audiences", "languages", "placements"]);
const CAP_STRATEGIES = new Set(["COST_CAP", "LOWEST_COST_WITH_BID_CAP", "TARGET_COST"]);

function atDay(date) {
  return date ? `${String(date).slice(0, 10)}T12:00:00+0000` : null;
}

/**
 * A RegionPicker selection as Meta's geo_locations.
 *
 * ⚠️ STATE CODES ARE NOT REGION KEYS AND A GUESS SPENDS THE BUDGET IN THE WRONG PLACE. The
 * picker hands back "CA" and Meta wants an opaque key, so the lookup is live — the same
 * resolver the launch path uses — and an unmatched state fails the edit rather than being
 * quietly dropped, which would shrink the target without anything looking wrong.
 */
async function geoLocationsFromIntent(accessToken, intent) {
  const plan = intentToPlanGeo(intent);
  if (plan.custom_locations?.length) return { custom_locations: plan.custom_locations };
  if (plan.regions?.length) {
    const { resolved, unresolved } = await resolveUsStateRegionKeys(accessToken, plan.regions);
    if (unresolved.length) {
      throw new Error(`Couldn't match these states to Meta regions: ${unresolved.join(", ")}. Pick them again and save.`);
    }
    return {
      regions: plan.regions
        .map((r) => {
          if (r && typeof r === "object" && r.key) return { key: String(r.key) };
          const hit = resolved.get(String(typeof r === "string" ? r : r?.code || "").toUpperCase());
          return hit ? { key: hit.key } : null;
        })
        .filter(Boolean),
    };
  }
  if (plan.countries?.length) return { countries: plan.countries };
  throw new Error("That location came back empty. Pick a location and save again.");
}

/** Read → merge → validate → write → confirm. The one path every targeting edit takes. */
async function writeTargeting({ accessToken, entity_id, edit, payload }) {
  const before = await getAdSet(accessToken, entity_id);
  const current = before?.targeting?.raw;
  if (!current) throw new Error("Couldn't read this ad set's current targeting from Meta.");

  const targeting = applyTargetingEdit(current, edit, payload);
  await updateAdSet(accessToken, entity_id, { targeting }, { validateOnly: true });
  await updateAdSet(accessToken, entity_id, { targeting });

  const after = await getAdSet(accessToken, entity_id);
  const applied = after?.targeting?.raw || targeting;

  // ⚠️ PLACEMENTS ARE CONFIRMED FIELD BY FIELD, NOT JUST RE-READ. Meta has accepted a
  // placement write and left the ad set unchanged, and "we sent it" is not the same claim as
  // "it is running there" when the answer decides where the money goes.
  if (edit === "placements") {
    const want = targeting.publisher_platforms || [];
    const got = applied.publisher_platforms || [];
    if (want.length !== got.length || !want.every((p) => got.includes(p))) {
      throw new Error(
        `Meta accepted the change but placements still show ${got.join(", ") || "unchanged"}. Try again or change it in Ads Manager.`,
      );
    }
    return {
      edit,
      previous_platforms: current.publisher_platforms || [],
      publisher_platforms: got,
    };
  }

  return { edit, previous_targeting: current, targeting: applied };
}

export async function executeEditAdSet({ accessToken, entity_id, actionParams }) {
  const { edit } = actionParams || {};

  if (TARGETING_EDITS.has(edit)) {
    // Placements arrive from two places: this page, and Blot's own edit_ad_set tool, which
    // has always sent a bare publisher_platforms list. Both shapes land on the same merge.
    if (edit === "placements" && Array.isArray(actionParams.publisher_platforms)) {
      return writeTargeting({
        accessToken, entity_id, edit,
        payload: { automatic: false, platforms: actionParams.publisher_platforms, positions: actionParams.positions },
      });
    }
    if (edit === "geo") {
      const geoLocations = actionParams.geo_locations
        || (await geoLocationsFromIntent(accessToken, actionParams.intent));
      return writeTargeting({ accessToken, entity_id, edit, payload: { geoLocations } });
    }
    return writeTargeting({ accessToken, entity_id, edit, payload: actionParams });
  }

  switch (edit) {
    case "name": {
      const name = String(actionParams.name || "").trim();
      if (!name) throw new Error("An ad set needs a name. Give it one and save again.");
      await updateAdSet(accessToken, entity_id, { name });
      const after = await getAdSet(accessToken, entity_id);
      if (after?.name !== name) throw new Error(`Meta accepted the rename but the ad set still reads "${after?.name}".`);
      return { edit, name };
    }

    case "spend_limits": {
      // ⚠️ THESE ONLY EXIST UNDER A CAMPAIGN BUDGET. Meta's own words: "to use this field,
      // daily budget must be specified in the Campaign". An ad set holding its own budget
      // gets the error before the API does, because Meta's version of it is unreadable.
      const before = await getAdSet(accessToken, entity_id);
      if (before?.dailyBudget || before?.lifetimeBudget) {
        throw new Error("This ad set holds its own budget, so its amount is the limit. Meta only takes spending limits when the campaign holds the money.");
      }
      const min = actionParams.min_cents == null ? null : Math.round(Number(actionParams.min_cents));
      const max = actionParams.max_cents == null ? null : Math.round(Number(actionParams.max_cents));
      if (min != null && max != null && min > max) {
        throw new Error("The minimum has to be below the maximum.");
      }
      await updateAdSet(accessToken, entity_id, { dailyMinSpendTarget: min, dailySpendCap: max });
      const after = await getAdSet(accessToken, entity_id);
      return {
        edit,
        previous: { min_cents: before?.dailyMinSpendTarget ?? null, max_cents: before?.dailySpendCap ?? null },
        min_cents: after?.dailyMinSpendTarget ?? null,
        max_cents: after?.dailySpendCap ?? null,
      };
    }

    case "bid_strategy": {
      const strategy = String(actionParams.bid_strategy || "").trim();
      if (!strategy) throw new Error("Pick a bid strategy.");
      const capCents = actionParams.bid_amount_cents == null ? null : Math.round(Number(actionParams.bid_amount_cents));
      if (CAP_STRATEGIES.has(strategy) && !(capCents > 0)) {
        throw new Error("A cap strategy needs an amount. Tell Meta the most it may pay per result.");
      }
      const before = await getAdSet(accessToken, entity_id);
      if (!before?.dailyBudget && !before?.lifetimeBudget) {
        throw new Error("The campaign holds the budget, so it holds the bid strategy. Change it on the campaign.");
      }
      await updateAdSet(accessToken, entity_id, {
        bidStrategy: strategy,
        bidAmount: CAP_STRATEGIES.has(strategy) ? capCents : null,
      });
      const after = await getAdSet(accessToken, entity_id);
      if (after?.bidStrategy !== strategy) {
        throw new Error(`Meta accepted the change but the bid strategy still reads ${after?.bidStrategy || "unchanged"}.`);
      }
      return { edit, previous_bid_strategy: before?.bidStrategy || null, bid_strategy: strategy, bid_amount_cents: capCents };
    }

    case "dayparting": {
      const before = await getAdSet(accessToken, entity_id);
      if (!before?.lifetimeBudget) {
        throw new Error("Picking specific hours needs a lifetime budget, and this ad set runs on a daily one.");
      }
      const w = actionParams.window;
      // Meta's adset_schedule is minute windows per day. No window is how it goes back to
      // running all the time, which is a real answer and not an empty field.
      const schedule = w && Array.isArray(w.days) && w.days.length
        ? [{
            days: w.days,
            start_minute: Math.max(0, Math.round(Number(w.startHour ?? w.start_hour) || 0)) * 60,
            end_minute: Math.min(1440, Math.round(Number(w.endHour ?? w.end_hour) || 24) * 60),
            timezone_type: "USER",
          }]
        : [];
      if (schedule.length && schedule[0].end_minute <= schedule[0].start_minute) {
        throw new Error("The end hour has to come after the start hour.");
      }
      await updateAdSet(accessToken, entity_id, { adsetSchedule: schedule }, { validateOnly: true });
      await updateAdSet(accessToken, entity_id, { adsetSchedule: schedule });
      return { edit, previous_schedule: before?.schedule || null, schedule };
    }

    case "schedule": {
      const before = await getAdSet(accessToken, entity_id);
      const started = before?.startTime ? new Date(before.startTime).getTime() <= Date.now() : false;
      const updates = {};
      if (!started && actionParams.start_date) updates.startTime = atDay(actionParams.start_date);
      if ("end_date" in actionParams) updates.endTime = atDay(actionParams.end_date) || "";
      if (!Object.keys(updates).length) {
        throw new Error("Nothing in that schedule can change on an ad set that has already started.");
      }
      await updateAdSet(accessToken, entity_id, updates);
      return { edit, ...updates };
    }

    /**
     * Book one or more budget increases (Meta's high demand periods) on this object.
     *
     * ⚠️ ADD ONLY, BECAUSE THE EDGE IS CREATE-ONLY. Meta does not support update or delete on
     * budget_schedules, so this never tries to reconcile a list — it creates exactly the
     * periods it was handed and reports what landed. The editor shows periods already on
     * Meta as records for the same reason.
     */
    case "budget_schedules": {
      const rows = normalizeBudgetSchedules(actionParams.budget_schedules).filter((r) => !r.meta_id);
      if (!rows.length) throw new Error("There is nothing new to schedule.");
      const { created, failed } = await createBudgetSchedules(accessToken, entity_id, rows);
      if (!created.length) {
        throw new Error(`Meta refused the budget schedule: ${failed[0]?.error || "no reason given"}.`);
      }
      if (failed.length) {
        throw new Error(
          `${created.length} of ${rows.length} periods were booked. The rest were refused: ${failed[0].error}. Add them again or set them in Ads Manager.`,
        );
      }
      return { edit, created: created.length };
    }

    default:
      throw new Error(`Unsupported ad-set edit: ${edit}`);
  }
}
