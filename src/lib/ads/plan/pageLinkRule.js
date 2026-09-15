/**
 * When an ad needs a page link, and which link it sends people to.
 *
 * Meta's rule, by objective: sales and traffic send people to a website, so Meta won't launch
 * them without one. A leads campaign needs one only when leads go to the site: an Instant Form
 * keeps them inside Facebook and Instagram. Awareness and engagement run on the ad itself, so
 * a link is optional, except in a carousel, whose cards are each a link.
 *
 * There is no stand-in for a missing link. The business homepage is a different page from the
 * one the ads sell, so an ad without a link is unfinished rather than sent somewhere else.
 * The builder, the launch checks and the push all read these, so they never disagree. Pure,
 * and safe on the client.
 */
import { getAdSets, getAdSetDestination, getAdSetLandingUrl, getCreativeAdSetIndex } from "./adSetAccessors";

const bare = (objective) => String(objective || "").toUpperCase().replace(/^OUTCOME_/, "");

/** @param {string|null} leadDestination WEBSITE or INSTANT_FORM, read for LEADS only */
export function needsPageLink(objective, leadDestination = null) {
  const o = bare(objective);
  if (o === "SALES" || o === "TRAFFIC") return true;
  return o === "LEADS" && leadDestination === "WEBSITE";
}

export const planObjective = (planData) => planData?.campaigns?.[0]?.objective || planData?.objective || null;

function adSetFor(planData, creative) {
  return getAdSets(planData)[getCreativeAdSetIndex(creative, planData)] || null;
}

/** Whether this ad can't launch without a link, from its ad set's destination. */
export function adNeedsPageLink(planData, creative) {
  const objective = planObjective(planData);
  const destination = getAdSetDestination(planData, adSetFor(planData, creative));
  if (needsPageLink(objective, destination)) return true;
  const onForm = bare(objective) === "LEADS" && destination === "INSTANT_FORM";
  return creative?.media_type === "carousel" && !onForm;
}

/** An ad's own Destination wins, and one the owner emptied is no link, the same as the field shows. */
export function linkFor(ownLink, fallback = null) {
  if (typeof ownLink === "string") return ownLink.trim() || null;
  return fallback || null;
}

/** The link an ad sends people to: its own Destination, else its ad set's, else the product's page. */
export function adPageLink(planData, creative, planLandingUrl = null) {
  return linkFor(creative?.landing_url, getAdSetLandingUrl(adSetFor(planData, creative)) || planLandingUrl);
}

/** Ad indexes that need a link and have none. */
export function adsMissingPageLink(planData, creatives, planLandingUrl = null) {
  return (creatives || [])
    .filter((c) => adNeedsPageLink(planData, c) && !adPageLink(planData, c, planLandingUrl))
    .map((c) => Number(c?.ad_index) || 0);
}
