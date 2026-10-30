/**
 * What edit_ad_set sends the execute route for an audience or location change, or the sentence
 * the model reads when the change cannot hold on Meta. Pure, so the rules are testable.
 *
 * ⚠️ UNDER ADVANTAGE+ AUDIENCE, GENDER AND A MAXIMUM AGE ARE NOT SETTINGS. Meta treats them as
 * hints it delivers past, and applyAudience drops them while Advantage+ is on. A card that said
 * "women only" and ran with Advantage+ on would read "Done" while nothing narrowed. So they are
 * refused unless the change turns Advantage+ off, which the owner is told it costs.
 */

const GENDER_CODES = { all: [], men: [1], women: [2] };
const CODE = /^[A-Z]{2}$/;

/**
 * @returns {{ payload: object, warnings: object[] } | { error: string }}
 */
export function audiencePayload({ age_min, age_max, genders, advantage_audience }) {
  if (age_min == null && age_max == null && genders == null && advantage_audience == null) {
    return { error: "Say what changes: age_min, age_max, genders or advantage_audience." };
  }
  const narrows = (genders && genders !== "all") || age_max != null;
  if (narrows && advantage_audience !== false) {
    return {
      error: "Gender and a maximum age only hold with Advantage+ audience off. Pass advantage_audience false and tell the owner it stops Meta reaching past their audience, or leave them out.",
    };
  }
  const warnings = [];
  if (advantage_audience === true && age_min > 25) {
    warnings.push({
      headline: "Meta caps this minimum age at 25.",
      text: "With Advantage+ audience on, Meta only holds a minimum age of 25 or younger, so the ad set is set to 25.",
      source: "meta_documented",
    });
  }
  return {
    warnings,
    payload: {
      edit: "audience",
      keepUnset: true, // anything left out keeps its live value (audienceFromLive)
      advantage: advantage_audience,
      ageMin: age_min,
      ageMax: age_max,
      genders: genders ? GENDER_CODES[genders] : undefined,
      // The card's own terms, for the record of what ran (fulfillRecommendations).
      age_min, age_max, advantage_audience,
      genders_label: genders,
    },
  };
}

/** @returns {{ payload: object } | { error: string }} */
export function geoPayload({ countries, us_states }) {
  const up = (list) => [...new Set((list || []).map((c) => String(c).trim().toUpperCase()).filter(Boolean))];
  const c = up(countries);
  const st = up(us_states).map((s) => s.replace(/^US-/, ""));
  if (!c.length === !st.length) {
    return { error: "Pass countries OR us_states, not both and not neither. The list replaces where the ad set runs now." };
  }
  const list = c.length ? c : st;
  const bad = list.filter((x) => !CODE.test(x));
  if (bad.length) return { error: `Use two-letter codes ("US", "CA"; states as "TX"). Not: ${bad.join(", ")}.` };
  return {
    payload: c.length
      ? { edit: "geo", intent: { type: "countries", countries: c }, countries: c }
      : { edit: "geo", intent: { type: "states", states: st }, us_states: st },
  };
}
