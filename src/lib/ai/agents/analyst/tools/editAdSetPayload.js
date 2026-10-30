/**
 * What edit_ad_set sends the execute route for an audience or location change, or the sentence
 * the model reads when the change cannot hold on Meta. Pure, so the rules are testable.
 *
 * ⚠️ UNDER ADVANTAGE+ AUDIENCE, GENDER AND A MAXIMUM AGE ARE NOT SETTINGS. Meta treats them as
 * hints it delivers past, and applyAudience drops them while Advantage+ is on. A card that said
 * "women only" and ran with Advantage+ on would read "Done" while nothing narrowed. So asking for
 * either turns Advantage+ off, and the card says so before the owner approves.
 *
 * ⚠️ THIS USED TO REFUSE AND LEAVE THE RETRY TO THE MODEL. Live (2026-10-29) the model got the
 * refusal, never called again, and told the owner the change was ready to approve: no card
 * existed. A rule the code can apply is applied here, where it cannot be skipped. Only a real
 * contradiction (gender with Advantage+ explicitly on) is still refused.
 */

const GENDER_CODES = { all: [], men: [1], women: [2] };
const CODE = /^[A-Z]{2}$/;

/**
 * @returns {{ payload: object, warnings: object[] } | { error: string }}
 */
export function audiencePayload({ age_min, age_max, genders, advantage_audience }, { liveAdvantage = null } = {}) {
  if (age_min == null && age_max == null && genders == null && advantage_audience == null) {
    return { error: "Say what changes: age_min, age_max, genders or advantage_audience." };
  }
  const narrows = (genders && genders !== "all") || age_max != null;
  if (narrows && advantage_audience === true) {
    return {
      error: "Gender and a maximum age only hold with Advantage+ audience off, so they cannot go with advantage_audience true. Ask the owner which they want.",
    };
  }
  const warnings = [];
  if (narrows && advantage_audience !== false) {
    advantage_audience = false;
    warnings.push({
      headline: "This turns off Advantage+ audience.",
      text: "Meta only holds a gender or a maximum age with Advantage+ audience off, so this switches it off. Meta stops reaching people outside these settings.",
      source: "meta_documented",
    });
  }
  // ⚠️ A MINIMUM ABOVE 25 UNDER ADVANTAGE+ RUNS AS 25 (applyAudience caps it). Left unchanged,
  // Advantage+ keeps its LIVE value, which the tool reads, so a card saying "30" over an ad set
  // that would get 25 says so, and the record holds the 25 that ran (dogfood, 2026-10-30).
  if ((advantage_audience ?? liveAdvantage) === true && age_min > 25) {
    warnings.push({
      headline: "Meta caps this minimum age at 25.",
      text: `Advantage+ audience is on, and Meta holds a minimum age of 25 at most while it is, so this sets 25. Holding ${age_min} means turning Advantage+ audience off.`,
      source: "meta_documented",
    });
    age_min = 25;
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
