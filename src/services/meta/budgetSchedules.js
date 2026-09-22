/**
 * Meta budget schedules ("high demand periods") — the edge that books a bigger budget for a
 * window ahead of time.
 *
 * ⚠️ ONE MODULE FOR BOTH LEVELS, BECAUSE IT IS LITERALLY ONE EDGE. Meta hangs
 * `/budget_schedules` off the campaign AND off the ad set, with the same four parameters,
 * and which one you post to is decided by which object holds the budget — not by a different
 * API. A campaigns/ copy and an adsets/ copy would be the same request written twice.
 *
 * ⚠️ CREATE AND READ ONLY. Meta does not support update or delete on this edge, so there is
 * deliberately no function here for either. A period that has been created is on the
 * campaign until it passes.
 *
 * Tokens are never logged.
 */

import { createMetaClient } from "@/services/integrations/meta";
import { toMetaBudgetSchedule } from "@/lib/ads/plan/budgetSchedules";

/**
 * Book one high demand period against a campaign or an ad set.
 *
 * @param {string} entityId a campaign id or an ad set id — whichever holds the budget
 * @param {{start_date:string,end_date:string,value_cents:number}} row a plan budget schedule
 * @returns {Promise<{id: string}>}
 */
export async function createBudgetSchedule(accessToken, entityId, row) {
  const client = createMetaClient(accessToken);
  const body = toMetaBudgetSchedule(row);
  const res = await client.request(`/${entityId}/budget_schedules`, { method: "POST", body });
  return { id: res?.id || null };
}

/**
 * Every period already booked on this object.
 *
 * ⚠️ IT IS THE ONLY WAY TO KNOW WHAT IS THERE. Nothing mirrors these into plan_data on a
 * campaign that was imported, or one whose periods were booked in Ads Manager, so the Setup
 * tab reads them from Meta rather than trusting a local list that was never the source.
 */
export async function getBudgetSchedules(accessToken, entityId) {
  const client = createMetaClient(accessToken);
  const res = await client.request(`/${entityId}/budget_schedules`, {
    params: { fields: "id,time_start,time_end,budget_value,budget_value_type", limit: 50 },
  });
  return (res?.data || []).map((p) => ({
    meta_id: p.id,
    start_date: dayFromUnix(p.time_start),
    end_date: dayFromUnix(p.time_end),
    // Only ABSOLUTE is ever written by Blot, but a period booked in Ads Manager may be a
    // MULTIPLIER — carried through as-is so the row can be SHOWN even though the summary
    // cannot state it in dollars.
    value_cents: p.budget_value_type === "ABSOLUTE" ? Number(p.budget_value) : null,
    value_type: p.budget_value_type || "ABSOLUTE",
  }));
}

/**
 * Book every period a plan carries against the object that now exists.
 *
 * ⚠️ IT NEVER FAILS THE LAUNCH. The campaign and its ads are already live at this point, and
 * a rejected Black Friday period is not a reason to strand a working campaign — so each one
 * is attempted and the failures come back as a list for the caller to log. Throwing here
 * would trigger push's archive-and-rethrow over a scheduled budget bump.
 */
export async function createBudgetSchedules(accessToken, entityId, rows = []) {
  const created = [];
  const failed = [];
  for (const row of rows) {
    try {
      const { id } = await createBudgetSchedule(accessToken, entityId, row);
      created.push({ ...row, meta_id: id });
    } catch (err) {
      failed.push({ row, error: err?.message || String(err) });
    }
  }
  return { created, failed };
}

function dayFromUnix(seconds) {
  const n = Number(seconds);
  if (!Number.isFinite(n) || n <= 0) return null;
  return new Date(n * 1000).toISOString().slice(0, 10);
}
