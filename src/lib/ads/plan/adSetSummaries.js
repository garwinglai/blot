/**
 * One-line summaries of an ad set's settings, in the words Meta uses.
 *
 * These read the ad set as it is stored and say what it will do — no decisions
 * here. They were inline in PlanAdSetCard; they live in lib now because the
 * settings page, the nav rail and the launch review all describe the same
 * values, and three copies of "what does empty mean" is how they drift.
 *
 * Pure — no IO.
 */

import { DAYPART_DAY_LABELS } from "./adSetEditTransforms";

const PLATFORM_NAMES = {
  facebook: "Facebook", instagram: "Instagram", audience_network: "Audience Network",
  messenger: "Messenger", threads: "Threads", whatsapp: "WhatsApp",
};

/** Geo: a radius, named states, or countries. */
export function regionSummary(adSet) {
  const t = adSet?.targeting || {};
  if (t.geo_unresolved) return "Not set";
  if (t.custom_locations?.length) {
    const cl = t.custom_locations[0];
    const unit = cl?.distance_unit === "kilometer" ? "km" : "mi";
    const city = t.local_address?.city;
    const radius = cl?.radius != null ? `${cl.radius}${unit}` : "local";
    return city ? `${radius} around ${city}` : `${radius} radius`;
  }
  if (t.cities?.length) return t.cities.map((c) => c?.name).filter(Boolean).join(", ") || "Cities";
  if (t.regions?.length) {
    const names = t.regions.map((r) => (typeof r === "string" ? r : r?.name || r?.code || r?.key)).filter(Boolean);
    return names.length <= 3 ? names.join(", ") : `${names.length} states`;
  }
  const countries = t.countries?.length ? t.countries : ["US"];
  return countries.join(", ");
}

/** Age, as Meta writes it. 65 is Meta's open-ended top. */
export function ageSummary(adSet) {
  const t = adSet?.targeting || {};
  const lo = typeof t.age_min === "number" ? t.age_min : 18;
  const hi = typeof t.age_max === "number" ? t.age_max : 65;
  return `${lo} to ${hi >= 65 ? "65+" : hi}`;
}

/** Detailed targeting. Empty is a decision (broad), not a blank. */
export function interestsSummary(adSet) {
  const list = adSet?.targeting?.interests;
  if (!Array.isArray(list) || list.length === 0) return "None, delivery stays broad";
  if (list.length <= 2) return list.map((i) => i?.name).filter(Boolean).join(", ");
  return `${list[0]?.name} and ${list.length - 1} more`;
}

/** Languages. Empty = every language, which is usually right. */
export function languagesSummary(adSet) {
  const list = adSet?.targeting?.locales;
  if (!Array.isArray(list) || list.length === 0) return "All languages";
  const names = list.map((l) => l?.name).filter(Boolean);
  return names.length <= 2 ? names.join(", ") : `${names[0]} and ${names.length - 1} more`;
}

/** Placements: Advantage+ or the platforms picked, flagged when positions are narrowed. */
export function placementsSummary(adSet) {
  const p = adSet?.targeting?.publisher_platforms;
  if (!Array.isArray(p) || p.length === 0) return "Advantage+ placements";
  const base = p.map((x) => PLATFORM_NAMES[x] || x).join(", ");
  const narrowed = p.some(
    (x) => Array.isArray(adSet?.targeting?.[`${x}_positions`]) && adSet.targeting[`${x}_positions`].length,
  );
  return narrowed ? `${base}, select positions` : base;
}

export function hourLabel(h) {
  if (h === 0 || h === 24) return "12am";
  if (h === 12) return "12pm";
  return h < 12 ? `${h}am` : `${h - 12}pm`;
}

function daysLabel(days) {
  const sorted = [...days].sort((a, b) => a - b);
  if (sorted.join() === "1,2,3,4,5") return "Mon to Fri";
  if (sorted.join() === "0,6") return "Weekends";
  if (sorted.length === 7) return "Every day";
  return sorted.map((d) => DAYPART_DAY_LABELS[d]).join(", ");
}

/** Ad scheduling: all the time (Meta's default) or the window picked. */
export function daypartingSummary(adSet) {
  const dp = adSet?.dayparting;
  if (!dp || !Array.isArray(dp.days) || !dp.days.length) return "Run ads all the time";
  return `${daysLabel(dp.days)}, ${hourLabel(dp.start_hour)} to ${hourLabel(dp.end_hour)}`;
}

/** What this ad set spends a day, and who decides it. */
export function budgetSummary(adSet, { budgetLevel, planDailyCents }) {
  if (budgetLevel !== "adset") {
    return planDailyCents > 0
      ? `$${(planDailyCents / 100).toFixed(2)} daily, from the campaign`
      : "From the campaign";
  }
  if (typeof adSet?.budget_cents === "number" && adSet.budget_cents > 0) {
    return `$${(adSet.budget_cents / 100).toFixed(2)} daily`;
  }
  if (typeof adSet?.budget_split_pct === "number") return `${adSet.budget_split_pct}% of the campaign budget`;
  return "Not set";
}
