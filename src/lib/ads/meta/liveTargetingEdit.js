/**
 * One field of a LIVE ad set's targeting, changed, with everything else left exactly as Meta
 * has it.
 *
 * ⚠️ META REPLACES TARGETING WHOLESALE ON EVERY UPDATE. Send it `{ age_min: 30 }` and the ad
 * set loses its locations, its placements, its exclusions and its interests. So an edit here
 * always starts from the spec Meta just handed back and returns the WHOLE spec with one thing
 * different. Every function is a merge, never a payload.
 *
 * ⚠️ GEO KEYS ARE RESOLVED BEFORE THIS FILE, NOT IN IT. Meta wants opaque region and city
 * keys and the plan stores state codes and city names, so the lookup is IO and lives in the
 * executor beside push's own resolver. This takes the resolved `geo_locations`.
 *
 * Pure — no IO. Every edit here is a Meta "significant edit", so the ad set re-enters the
 * learning phase. The UI says so before the save (see lib/ads/meta/relearnWarning).
 */

import { PLACEMENT_PLATFORMS, PLACEMENT_POSITIONS } from "@/lib/ads/plan/adSetEditTransforms";

/** Meta's own ceiling on the one age control Advantage+ promises to respect. */
export const ADVANTAGE_MIN_AGE_CEILING = 25;

const POSITION_KEYS = PLACEMENT_PLATFORMS.map((p) => `${p}_positions`);

/** Audience ids as Meta stores them, deduped, dropping blanks. */
function audienceRefs(ids) {
  const seen = new Set();
  const out = [];
  for (const raw of Array.isArray(ids) ? ids : []) {
    const id = String(typeof raw === "object" ? raw?.id : raw || "");
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({ id });
  }
  return out;
}

/**
 * Advantage+ on or off, and the demographics each mode actually obeys.
 *
 * ⚠️ TURNING ADVANTAGE+ ON CLEARS THE MAXIMUM AND THE GENDERS, because Meta treats them as
 * suggestions it delivers past. Leaving them on the spec ships a narrowing the form does not
 * show and nobody can rely on. This is the same rule the draft's buildAdSetAudienceUpdate
 * follows, so a campaign reads the same before and after it went live.
 */
export function applyAudience(current, { advantage, ageMin, ageMax, genders } = {}) {
  const t = { ...(current || {}) };
  const automation = { ...(t.targeting_automation || {}) };
  if (advantage !== false) {
    automation.advantage_audience = 1;
    t.targeting_automation = automation;
    const floor = Math.round(Number(ageMin) || 0);
    t.age_min = floor >= 18 ? Math.min(ADVANTAGE_MIN_AGE_CEILING, floor) : 18;
    delete t.age_max;
    delete t.genders;
    return t;
  }
  automation.advantage_audience = 0;
  t.targeting_automation = automation;
  const lo = Math.min(65, Math.max(18, Math.round(Number(ageMin) || 18)));
  const hi = Math.min(65, Math.max(lo, Math.round(Number(ageMax) || 65)));
  t.age_min = lo;
  t.age_max = hi;
  const g = Array.isArray(genders) ? genders.filter((x) => x === 1 || x === 2) : [];
  if (g.length === 1) t.genders = g;
  else delete t.genders;
  return t;
}

/**
 * The locations, already resolved to Meta's own shape.
 *
 * ⚠️ ONE LOCATION TYPE AT A TIME, exactly as push writes it. Countries alongside regions
 * broadens the buy to the whole country, which is the opposite of what picking three states
 * meant. Whatever the resolver produced replaces geo_locations entirely.
 */
export function applyGeo(current, geoLocations) {
  const geo = geoLocations || {};
  const kinds = ["custom_locations", "regions", "cities", "countries", "zips"];
  if (!kinds.some((k) => Array.isArray(geo[k]) && geo[k].length)) {
    throw new Error("That location came back empty. An ad set with nowhere to run would stop delivering.");
  }
  return { ...(current || {}), geo_locations: geo };
}

/** Detailed targeting. Meta's current structure is flexible_spec, and empty clears it. */
export function applyInterests(current, interests) {
  const t = { ...(current || {}) };
  const seen = new Set();
  const clean = (Array.isArray(interests) ? interests : [])
    .map((i) => ({ id: String(i?.id ?? ""), name: i?.name || "" }))
    .filter((i) => {
      if (!i.id || !i.name || seen.has(i.id)) return false;
      seen.add(i.id);
      return true;
    });
  // Both keys are cleared first: an ad set built years ago can carry the legacy flat
  // `interests` list, and leaving it behind would union with the new flexible_spec.
  delete t.interests;
  delete t.flexible_spec;
  if (clean.length) t.flexible_spec = [{ interests: clean }];
  return t;
}

/** Lists to target and lists to keep out. Meta rejects an id that appears in both. */
export function applyCustomAudiences(current, { include = [], exclude = [] } = {}) {
  const t = { ...(current || {}) };
  const inc = audienceRefs(include);
  const excluded = new Set(audienceRefs(exclude).map((a) => a.id));
  const kept = inc.filter((a) => !excluded.has(a.id));
  if (kept.length) t.custom_audiences = kept; else delete t.custom_audiences;
  if (excluded.size) t.excluded_custom_audiences = [...excluded].map((id) => ({ id }));
  else delete t.excluded_custom_audiences;
  return t;
}

/** Languages, as the raw numeric locale keys Meta wants. Empty means every language. */
export function applyLanguages(current, locales) {
  const t = { ...(current || {}) };
  const keys = [...new Set((Array.isArray(locales) ? locales : [])
    .map((l) => Number(typeof l === "object" ? l?.key : l))
    .filter((n) => Number.isFinite(n)))];
  if (keys.length) t.locales = keys; else delete t.locales;
  return t;
}

/**
 * Placements. Advantage+ is every platform, never an empty list.
 *
 * ⚠️ EMPTY IS NOT AUTOMATIC ON AN UPDATE. On a CREATE, omitting publisher_platforms tells
 * Meta to place the ads everywhere. On an UPDATE the field is already set, and sending []
 * is rejected, so widening back to automatic means naming every platform. This is the rule
 * the existing placements executor already followed, kept here now that it is one of eight.
 */
export function applyPlacements(current, { automatic, platforms, positions } = {}) {
  const t = { ...(current || {}) };
  for (const key of POSITION_KEYS) delete t[key];
  const picked = automatic
    ? [...PLACEMENT_PLATFORMS]
    : [...new Set((Array.isArray(platforms) ? platforms : []).filter((p) => PLACEMENT_PLATFORMS.includes(p)))];
  if (!picked.length) {
    throw new Error("Pick at least one platform. An ad set with none has nowhere to run.");
  }
  t.publisher_platforms = picked;
  if (!automatic) {
    for (const p of picked) {
      const all = (PLACEMENT_POSITIONS[p] || []).map((o) => o.key);
      const sel = [...new Set((positions?.[p] || []).filter((k) => all.includes(k)))];
      // A full or empty selection means "every position", which Meta reads as no key at all.
      if (sel.length && sel.length < all.length) t[`${p}_positions`] = sel;
    }
  }
  return t;
}

/**
 * A partial audience change (Blot's edit_ad_set, `keepUnset`) made whole from the live spec.
 *
 * ⚠️ applyAudience READS A MISSING VALUE AS A CHOICE: no `advantage` turns Advantage+ ON and no
 * minimum age means 18. The Setup form always sends every field, so that is right there. A card
 * that only raises the minimum age sends one field, and without this it would also switch on
 * Advantage+ and drop the ad set's gender. Anything the change leaves out keeps its live value.
 */
export function audienceFromLive(current, change = {}) {
  const t = current || {};
  return {
    advantage: change.advantage ?? t.targeting_automation?.advantage_audience === 1,
    ageMin: change.ageMin ?? t.age_min,
    ageMax: change.ageMax ?? t.age_max,
    genders: change.genders ?? t.genders,
  };
}

/** The one door: a semantic edit and the live spec in, the whole next spec out. */
export const TARGETING_EDITS = {
  audience: (current, payload) => applyAudience(current, payload?.keepUnset ? audienceFromLive(current, payload) : payload),
  geo: (current, payload) => applyGeo(current, payload?.geoLocations ?? payload),
  interests: (current, payload) => applyInterests(current, payload?.interests ?? payload),
  custom_audiences: applyCustomAudiences,
  languages: (current, payload) => applyLanguages(current, payload?.locales ?? payload),
  placements: applyPlacements,
};

export function applyTargetingEdit(current, edit, payload) {
  const fn = TARGETING_EDITS[edit];
  if (!fn) throw new Error(`Unsupported targeting edit: ${edit}`);
  return fn(current, payload);
}
