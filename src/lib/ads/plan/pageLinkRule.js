/**
 * When an ad needs a page link, and which link it sends people to.
 *
 * Meta's rule, by objective: sales and traffic send people to a website, so Meta won't launch
 * them without one. A leads campaign needs one only when leads go to the site: an Instant Form
 * keeps them inside Facebook and Instagram. Awareness and engagement run on the ad itself, so
 * a link is optional, except in a carousel: Meta's link_data reference says its link "is
 * required for a carousel ad".
 *
 * The link is the ad's Destination field and nothing else. Blot fills it when it builds the
 * ads, so an empty one means there was no link to fill, and an ad that needs one is unfinished
 * until the owner enters it. The builder, the launch checks and the push all read these, so
 * they never disagree. Pure, and safe on the client.
 */
import { getAdSets, getAdSetDestination, getCreativeAdSetIndex } from "./adSetAccessors";

const bare = (objective) => String(objective || "").toUpperCase().replace(/^OUTCOME_/, "");

/** @param {string|null} leadDestination WEBSITE or INSTANT_FORM, read for LEADS only */
export function needsPageLink(objective, leadDestination = null) {
  const o = bare(objective);
  if (o === "SALES" || o === "TRAFFIC") return true;
  return o === "LEADS" && leadDestination === "WEBSITE";
}

export const planObjective = (planData) => planData?.campaigns?.[0]?.objective || planData?.objective || null;

/** Whether this ad can't launch without a link, from its ad set's destination. */
export function adNeedsPageLink(planData, creative) {
  const objective = planObjective(planData);
  const adSet = getAdSets(planData)[getCreativeAdSetIndex(creative, planData)] || null;
  const destination = getAdSetDestination(planData, adSet);
  if (needsPageLink(objective, destination)) return true;
  const onForm = bare(objective) === "LEADS" && destination === "INSTANT_FORM";
  return creative?.media_type === "carousel" && !onForm;
}

/** The ad's Destination, or null when it is empty. */
export function adPageLink(creative) {
  const link = creative?.landing_url;
  return (typeof link === "string" && link.trim()) || null;
}

/** Ad indexes that need a link and have none. */
export function adsMissingPageLink(planData, creatives) {
  return (creatives || [])
    .filter((c) => adNeedsPageLink(planData, c) && !adPageLink(c))
    .map((c) => Number(c?.ad_index) || 0);
}
