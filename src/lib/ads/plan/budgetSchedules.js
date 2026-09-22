/**
 * Budget scheduling — Meta's "high demand periods". A window in which Meta spends MORE than
 * the daily budget, booked ahead of time: Black Friday, a launch day, the weekend.
 *
 * ⚠️ IT ATTACHES TO WHICHEVER OBJECT HOLDS THE BUDGET, WHICH IS WHY THERE IS NO SINGLE
 * PLACE FOR IT. Under a campaign budget the edge is POST /<campaign_id>/budget_schedules;
 * under ad set budgets it is POST /<adset_id>/budget_schedules. Storing one list on the plan
 * and fanning it out would be wrong in the one mode that matters: "add $50 a day" written to
 * three ad sets is $150 a day, not $50. So the list lives where the money lives — plan level
 * under CBO, on the ad set under ABO — exactly as the amount itself does.
 *
 * ⚠️ `value` IS AN INCREASE, NOT THE NEW TOTAL. Meta's own words: budget_value is the
 * "amount of budget increase during the high demand period". Reading it as the new total
 * would silently double every scheduled bump.
 *
 * ⚠️ ABSOLUTE ONLY, DELIBERATELY, UNTIL MULTIPLIER IS PROBED. Meta's budget_value_type also
 * takes MULTIPLIER, and the docs do not say what unit an int64 multiplier is in — `2` for
 * 2×, or `200` for basis points. Guessing wrong either errors the push or asks Meta for 200×
 * the daily budget, and this is the one field where being wrong spends money. ABSOLUTE's
 * unit is not in doubt: cents, the account currency's minimum unit, the same as every other
 * budget field Blot sends. Add MULTIPLIER once a validate_only probe has answered it — see
 * resolveOptimization's "PROBED, NOT READ OFF THE DOCS" note for the precedent.
 *
 * ⚠️ THE EDGE IS CREATE-ONLY. Meta's docs say update and delete are not supported on it, so
 * a period that has reached Meta cannot be edited back out from here. That is why a row
 * carrying a meta_id is shown as a record rather than a field, and why the editor says so
 * instead of offering a remove that would not land.
 *
 * Limits are Meta's: a period may not take the budget above 8× its daily amount, there may
 * be at most 50 per object, and a period must run at least 3 hours (a whole day, here, so
 * that one is satisfied by construction).
 *
 * Pure — no IO, no React.
 */

/** Meta's ceiling: a high demand period may not take spend above this multiple of the base. */
export const MAX_BUDGET_MULTIPLE = 8;

/** Meta's ceiling on how many periods one campaign or ad set may carry. */
export const MAX_BUDGET_SCHEDULES = 50;

/** Whatever is stored, as a clean array. Anything malformed is dropped rather than rendered. */
export function normalizeBudgetSchedules(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((r) => r && r.start_date && r.end_date && Number(r.value_cents) > 0)
    .map((r) => ({
      id: String(r.id || `${r.start_date}_${r.end_date}`),
      start_date: String(r.start_date).slice(0, 10),
      end_date: String(r.end_date).slice(0, 10),
      /** Cents ADDED to the daily budget for the window, never the new total. */
      value_cents: Math.round(Number(r.value_cents)),
      // Set once the period exists on Meta. Its presence is what makes a row a record.
      meta_id: r.meta_id || null,
    }))
    .sort((a, b) => a.start_date.localeCompare(b.start_date));
}

/** Where the list lives: the plan under a campaign budget, the ad set under ad set budgets. */
export function readBudgetSchedules({ planData, adSet, budgetLevel }) {
  return normalizeBudgetSchedules(
    budgetLevel === "adset" ? adSet?.budget_schedules : planData?.budget_schedules,
  );
}

/** The row for the settings page: how many are booked, or Meta's own "None". */
export function budgetSchedulesSummary(list) {
  const rows = normalizeBudgetSchedules(list);
  if (!rows.length) return "None scheduled";
  return rows.length === 1 ? "1 increase scheduled" : `${rows.length} increases scheduled`;
}

/** What one period does, in money. */
export function describeBudgetSchedule(row, baseCents = 0) {
  const dates = `${formatDay(row.start_date)} – ${formatDay(row.end_date)}`;
  const add = `+${money(row.value_cents)} a day`;
  if (!baseCents) return `${dates} · ${add}`;
  return `${dates} · ${add} → ${money(baseCents + row.value_cents)} a day`;
}

/** The daily amount Meta will spend inside the window. 0 base means we cannot say. */
export function raisedDailyCents(row, baseCents = 0) {
  return baseCents ? baseCents + Math.round(Number(row?.value_cents) || 0) : 0;
}

/**
 * Why Meta would refuse this period, in the owner's words — or null.
 *
 * ⚠️ CHECKED HERE RATHER THAN AT THE API, because the API call happens at PUSH, minutes or
 * days after the row was typed, and a launch that half-succeeds because period four was 9×
 * the budget is a bad way to learn the ceiling.
 */
export function budgetScheduleError(row, baseCents = 0) {
  if (!row?.start_date || !row?.end_date) return "Pick a start and an end date.";
  if (row.end_date < row.start_date) return "The end date has to come after the start date.";
  if (!(Number(row.value_cents) > 0)) return "Enter how much to add to the daily budget.";
  if (baseCents > 0 && raisedDailyCents(row, baseCents) > baseCents * MAX_BUDGET_MULTIPLE) {
    return `Meta will not spend more than ${MAX_BUDGET_MULTIPLE}× your daily budget in a scheduled period. The most you can add is ${money(baseCents * (MAX_BUDGET_MULTIPLE - 1))} a day.`;
  }
  return null;
}

/**
 * One row as Meta's edge wants it. Times are unix SECONDS, and the window is the whole of
 * both days — a period dated the 28th to the 29th runs to the end of the 29th, which is what
 * anyone picking those dates means.
 */
export function toMetaBudgetSchedule(row) {
  return {
    time_start: Math.floor(Date.parse(`${row.start_date}T00:00:00Z`) / 1000),
    time_end: Math.floor(Date.parse(`${row.end_date}T23:59:59Z`) / 1000),
    budget_value: Math.round(Number(row.value_cents)),
    budget_value_type: "ABSOLUTE",
  };
}

function money(cents) {
  const dollars = (Number(cents) || 0) / 100;
  return `$${dollars % 1 === 0 ? dollars.toLocaleString() : dollars.toFixed(2)}`;
}

function formatDay(iso) {
  try {
    return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  } catch { return iso; }
}
