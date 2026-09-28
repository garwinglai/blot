/**
 * Meta's targeting rules for a campaign that declares a special ad category, applied at the
 * one door to Meta.
 *
 * The strategy is checked against these before it is recorded (checkStrategy), so this is
 * the net for everything that reaches push some other way: a plan edited after the build,
 * one built before the rules were checked, a lookalike the builder adds as a signal. Meta's
 * rules for Housing, Employment and Financial Products and Services, from the Marketing API's
 * special ad category reference: ages fixed at 18-65+, no gender, a radius of at least 15
 * miles (25 km), no lookalike audiences, no detailed interest targeting. Politics carries no
 * targeting rules, only authorization. Pure.
 */
import { TARGETING_RESTRICTED } from "@/lib/ads/business/specialAdCategories";

const MIN_RADIUS = Object.freeze({ mile: 15, kilometer: 25 });

export const restrictsTargeting = (categories) => (categories || []).some((c) => TARGETING_RESTRICTED.includes(c));

/** The targeting Meta will take under these categories, and what had to change to get there. */
export function enforceSpecialCategoryTargeting(targeting, categories) {
  if (!restrictsTargeting(categories)) return { targeting, changed: [] };
  const next = { ...targeting, geo_locations: { ...(targeting.geo_locations || {}) } };
  const changed = [];

  if (next.age_min !== undefined && next.age_min !== 18) changed.push("age_min");
  next.age_min = 18;
  if (next.age_max !== undefined) { delete next.age_max; changed.push("age_max"); }
  if (next.genders !== undefined) { delete next.genders; changed.push("genders"); }
  if (next.flexible_spec !== undefined) { delete next.flexible_spec; changed.push("interests"); }

  const locations = next.geo_locations.custom_locations;
  if (Array.isArray(locations)) {
    next.geo_locations.custom_locations = locations.map((loc) => {
      const unit = loc?.distance_unit === "kilometer" ? "kilometer" : "mile";
      if (!(Number(loc?.radius) < MIN_RADIUS[unit])) return loc;
      changed.push("radius");
      return { ...loc, radius: MIN_RADIUS[unit], distance_unit: unit };
    });
  }
  return { targeting: next, changed };
}

/** Lookalikes are unavailable under the restricted categories; other custom audiences stay. */
export function withoutLookalikes(audiences, categories) {
  if (!restrictsTargeting(categories)) return audiences;
  return (audiences || []).filter((a) => !String(a?.role || "").startsWith("lookalike"));
}

/**
 * The countries a declared category applies in, which Meta requires alongside it (ISO alpha-2).
 * Read off where the ad sets deliver. States and a radius around an address carry no country
 * of their own, and state targeting is US-only here, so those count as US.
 */
export function specialCategoryCountries(adSets) {
  const found = new Set();
  for (const adSet of adSets || []) {
    const t = adSet?.targeting || {};
    (t.countries || []).forEach((c) => c && found.add(String(c).toUpperCase()));
    (t.cities || []).forEach((c) => c?.country && found.add(String(c.country).toUpperCase()));
    (t.custom_locations || []).forEach((l) => l?.country && found.add(String(l.country).toUpperCase()));
    if (t.regions?.length || (t.cities?.length && !t.cities.some((c) => c?.country)) || (t.custom_locations?.length && !t.custom_locations.some((l) => l?.country))) found.add("US");
  }
  return found.size ? [...found] : ["US"];
}
