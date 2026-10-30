/**
 * What an edit_adset card says, by which part of the ad set it changes. One action_type carries
 * placements, audience and location edits (`payload.edit`), and a card titled "Change where this
 * ad set runs" over an age change reads as the wrong move.
 */

const VERB = {
  placements: "Change where this ad set runs",
  audience: "Change who this ad set reaches",
  geo: "Change where this ad set reaches",
};
const GENDER = { 1: "men", 2: "women" };

export const editAdSetVerb = (edit) => VERB[edit] || VERB.placements;

/** The audience Meta reports after the write, from the ad set's read-back targeting. */
function audienceLine(t = {}) {
  const advantage = t.targeting_automation?.advantage_audience === 1;
  const ages = t.age_max ? `ages ${t.age_min || 18} to ${t.age_max}` : `ages ${t.age_min || 18} and up`;
  const gender = t.genders?.length === 1 ? `, ${GENDER[t.genders[0]] || "all genders"} only` : "";
  return `Now reaching ${ages}${gender}, Advantage+ audience ${advantage ? "on" : "off"}.`;
}

/** The result line for an audience or location edit, or null for placements (the card's own). */
export function editAdSetResult(payload = {}, data = {}) {
  if (payload.edit === "audience") return `${audienceLine(data?.result?.targeting)} Meta is re-learning.`;
  if (payload.edit === "geo") {
    const places = payload.countries?.length ? payload.countries : (payload.us_states || []);
    return `Now running in ${places.join(", ")}. Meta is re-learning.`;
  }
  return null;
}
