/**
 * The Meta targeting_spec for a DRAFT ad set, so Ads Manager's audience estimate
 * can be asked for before anything is pushed.
 *
 * ⚠️ IT MUST DESCRIBE THE SAME AUDIENCE THE PUSH WILL SEND. An estimate built
 * from a looser spec is worse than no estimate: it reads as a promise about an
 * audience nobody is buying. So this mirrors push.js field for field, and the
 * one thing it cannot do alone — turning stored state codes and city names into
 * Meta's opaque geo keys — is passed in by the caller, which has the token to
 * look them up (see the estimate route).
 *
 * Returns { spec, missing }: `missing` names what could not be resolved, so the
 * caller can say why there is no estimate instead of showing a wrong one.
 *
 * Pure — no IO.
 */

/**
 * Both resolvers hand back Map(→ { key, name }), never a bare key, and
 * resolveCityKeys lowercases the name it keys by. Reading the lookup on its own
 * terms is what keeps a states- or city-targeted ad set from silently sizing the
 * whole country instead.
 */
const keyOf = (entry) => (entry && typeof entry === "object" ? entry.key : entry) ?? null;
const cityKey = (lookup, name) => keyOf(lookup?.get?.(String(name || "").toLowerCase()));

export function buildEstimateTargeting(adSet, { regionKeys = null, cityKeys = null } = {}) {
  const t = adSet?.targeting || {};
  if (t.geo_unresolved) return { spec: null, missing: "location" };

  const geo = {};
  if (t.custom_locations?.length) {
    geo.custom_locations = t.custom_locations.map((c) => ({
      latitude: c.latitude, longitude: c.longitude,
      radius: c.radius, distance_unit: c.distance_unit || "mile",
    }));
  } else if (t.cities?.length) {
    const keys = t.cities.map((c) => cityKey(cityKeys, c?.name ?? c) ?? c?.key).filter(Boolean);
    if (keys.length !== t.cities.length) return { spec: null, missing: "cities" };
    geo.cities = keys.map((key) => ({ key }));
  } else if (t.regions?.length) {
    const keys = t.regions
      .map((r) => keyOf(regionKeys?.get?.(typeof r === "string" ? r : r?.code ?? r?.key ?? r?.name)) ?? r?.key)
      .filter(Boolean);
    if (keys.length !== t.regions.length) return { spec: null, missing: "states" };
    geo.regions = keys.map((key) => ({ key }));
  } else {
    geo.countries = t.countries?.length ? t.countries : ["US"];
  }

  const spec = { geo_locations: geo };
  if (typeof t.age_min === "number") spec.age_min = t.age_min;
  if (typeof t.age_max === "number") spec.age_max = t.age_max;
  if (Array.isArray(t.genders) && t.genders.length) spec.genders = t.genders;

  // Interests bind delivery only with Advantage+ off. With it on they are a
  // starting point Meta delivers past, and sending them would estimate a
  // narrower audience than the one that will actually be bought.
  const advantageOn = t.advantage_audience !== false;
  const interests = (t.interests || []).map((i) => ({ id: String(i?.id ?? i), name: i?.name })).filter((i) => i.id && i.name);
  if (!advantageOn && interests.length) spec.flexible_spec = [{ interests }];
  if (advantageOn) spec.targeting_automation = { advantage_audience: 1 };

  const included = (t.custom_audiences || []).map((a) => ({ id: String(a?.id ?? a) })).filter((a) => a.id && a.id !== "cold_prospecting");
  const excluded = (t.excluded_custom_audiences || []).map((a) => ({ id: String(a?.id ?? a) })).filter((a) => a.id);
  if (included.length) spec.custom_audiences = included;
  if (excluded.length) spec.excluded_custom_audiences = excluded;

  if (Array.isArray(t.publisher_platforms) && t.publisher_platforms.length) {
    spec.publisher_platforms = t.publisher_platforms;
  }

  return { spec, missing: null };
}
