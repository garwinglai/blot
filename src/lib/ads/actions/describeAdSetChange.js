/**
 * An ad set edit in words, from the values that run, never from a sentence the model wrote.
 *
 * ⚠️ THE CARD'S LINE WAS THE MODEL'S OWN SUMMARY. It read "Raise the minimum age to 30" over a
 * change that would run as 25 (Advantage+ caps it), because the words and the values came from
 * different places (dogfood, 2026-10-30). Every fact here is already in the payload, so the
 * approval card and the done line both derive from it. Pure, shared by both.
 *
 * Takes the normalized change: age_min, age_max, genders ("all" | "men" | "women"),
 * advantage_audience (boolean), countries / us_states (codes), publisher_platforms.
 */

const PLATFORM = { facebook: "Facebook", instagram: "Instagram", audience_network: "Audience Network", messenger: "Messenger" };

export function describePlatforms(list = []) {
  if (!list.length) return "the selected placements";
  if (list.length >= 4) return "all placements (Advantage+)";
  return list.map((p) => PLATFORM[p] || p).join(", ");
}

/** The parts of an audience change, only those it touches. */
export function describeAudience({ age_min, age_max, genders, advantage_audience } = {}) {
  const parts = [];
  if (age_min && age_max) parts.push(`ages ${age_min} to ${age_max}`);
  else if (age_min) parts.push(`minimum age ${age_min}`);
  else if (age_max) parts.push(`maximum age ${age_max}`);
  if (genders) parts.push(genders === "all" ? "all genders" : `${genders} only`);
  if (typeof advantage_audience === "boolean") parts.push(`Advantage+ audience ${advantage_audience ? "on" : "off"}`);
  return parts.join(", ");
}

/** One sentence for an edit_adset change, capitalized, no trailing full stop. */
export function describeAdSetChange(edit, change = {}) {
  if (edit === "audience") {
    const text = describeAudience(change);
    return text ? text.charAt(0).toUpperCase() + text.slice(1) : "Change the audience";
  }
  if (edit === "geo") return `Run only in ${(change.countries?.length ? change.countries : change.us_states || []).join(", ")}`;
  return `Run on ${describePlatforms(change.publisher_platforms)}`;
}
