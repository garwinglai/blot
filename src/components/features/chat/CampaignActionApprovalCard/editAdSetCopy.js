/**
 * What an edit_adset card says, by which part of the ad set it changes. One action_type carries
 * placements, audience and location edits (`payload.edit`), and a card titled "Change where this
 * ad set runs" over an age change reads as the wrong move.
 */

import { describeAudience } from "@/lib/ads/actions/describeAdSetChange";

const VERB = {
  placements: "Change where this ad set runs",
  audience: "Change who this ad set reaches",
  geo: "Change where this ad set reaches",
};
const GENDER = { 1: "men", 2: "women" };

export const editAdSetVerb = (edit) => VERB[edit] || VERB.placements;

/** The audience Meta reports after the write, from the ad set's read-back targeting. */
function audienceLine(t = {}) {
  const text = describeAudience({
    age_min: t.age_min || 18,
    age_max: t.age_max || null,
    genders: t.genders?.length === 1 ? GENDER[t.genders[0]] : null,
    advantage_audience: t.targeting_automation?.advantage_audience === 1,
  });
  return `Now reaching ${text}.`;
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
