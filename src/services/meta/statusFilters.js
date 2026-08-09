/**
 * Meta Marketing API - effective_status filters for list edges.
 *
 * Everything we show and analyze is the CURRENT account: active, paused, in review,
 * and pushed-but-not-live campaigns. Archived and deleted objects stay out. They are
 * things the owner already removed, and letting them back in buries the handful of
 * campaigns that matter under years of dead ones.
 *
 * Meta's list edges hide archived objects by default, but only by default — the
 * moment a request names its own `effective_status` list, that list is the whole
 * truth. Leaving a status out silently drops those rows, so each list below has to
 * name every status we DO want. They are per level because Meta's vocabulary differs
 * by level: an ad can be ADSET_PAUSED or DISAPPROVED, a campaign cannot, and naming a
 * status Meta doesn't know at that level errors the whole request.
 *
 * DELETED is absent everywhere: the management edges reject truly-deleted objects
 * (error 100, subcode 1815001), and their config no longer exists, so they can only be
 * counted at all through the Insights endpoint. Nothing asks for them.
 *
 * The one exception is CAMPAIGN_STATUSES_WITH_ARCHIVED, used by exactly one caller —
 * see the note on that constant.
 */

export const CAMPAIGN_READ_STATUSES = [
  "ACTIVE",
  "PAUSED",
  "IN_PROCESS",
  "WITH_ISSUES",
];

export const ADSET_READ_STATUSES = [
  "ACTIVE",
  "PAUSED",
  "CAMPAIGN_PAUSED",
  "IN_PROCESS",
  "WITH_ISSUES",
];

export const AD_READ_STATUSES = [
  "ACTIVE",
  "PAUSED",
  "CAMPAIGN_PAUSED",
  "ADSET_PAUSED",
  "IN_PROCESS",
  "WITH_ISSUES",
  "PENDING_REVIEW",
  "DISAPPROVED",
  "PREAPPROVED",
  "PENDING_BILLING_INFO",
];

/**
 * Campaign statuses INCLUDING archived. Only syncMetaCampaignsToDb uses this, and it
 * never renders anything: archiving a campaign in Ads Manager would otherwise drop it
 * off the sync list, leaving our own row reading "live" forever. The sync can only
 * correct a status it can still see, so it looks at archived campaigns precisely to
 * mark them finished — which is what keeps them out of everything else.
 */
export const CAMPAIGN_STATUSES_WITH_ARCHIVED = [...CAMPAIGN_READ_STATUSES, "ARCHIVED"];

/** Works on a raw Meta node (effective_status) or a transformed one (effectiveStatus). */
export function isArchivedEntity(entity) {
  const status = entity?.effectiveStatus || entity?.effective_status;
  return status === "ARCHIVED" || status === "DELETED";
}

/**
 * Stable sort putting still-running entities ahead of archived ones.
 *
 * A safety net for surfaces that truncate (the campaign picker's first page), not a
 * substitute for the filters above: with those in place there is normally nothing
 * archived left to sort. It earns its keep on lists assembled from mixed sources, or
 * if a caller ever passes its own status list that lets archived through.
 */
export function sortLiveFirst(entities = []) {
  return [...entities].sort((a, b) => Number(isArchivedEntity(a)) - Number(isArchivedEntity(b)));
}
