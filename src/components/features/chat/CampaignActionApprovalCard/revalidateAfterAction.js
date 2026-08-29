import { mutate } from "swr";

/**
 * What has to be re-read after an action lands on Meta.
 *
 * ⚠️ MATCHING ON THE ENTITY WE ACTED ON IS NOT ENOUGH, AND THAT WAS THE BUG. Pausing an ad
 * or changing an ad set's budget gives us an AD or AD SET id, while every campaign-scoped
 * view that should now change is keyed by the CAMPAIGN — `adsets?campaignId=…`,
 * `ads?campaignId=…`. Those strings never contain the child's id, so the old matcher
 * revalidated nothing for exactly the two levels most actions happen at, and the Setup tab
 * went on showing the value from before the change until someone reloaded the page. The
 * execute route now returns `campaign_id` (it had already resolved the parent for its own
 * ownership check), which is the id that actually reaches those keys.
 *
 * ⚠️ AND THE OLD PATH WAS WRONG ANYWAY: it tested `/api/meta/campaigns`, but the route is
 * `/api/ads/meta/campaigns`, so that clause had never matched anything since the routes
 * moved. It looked like coverage and was dead string.
 *
 * Deliberately NOT "revalidate everything under /api/ads/meta/": that re-reads every
 * campaign in the account against Meta's rate limit to refresh one. Scoped to keys that
 * mention an id we touched, plus the two list/health reads whose contents change without
 * naming it.
 *
 * @param {string} key      an SWR cache key
 * @param {string[]} ids    entity + parent-campaign ids involved in this action
 */
export function touchedByAction(key, ids = []) {
  if (typeof key !== "string") return false;
  // The campaigns LIST is keyed by ad account, so it names no campaign — but a pause or a
  // budget change shows in its rows, so it always re-reads.
  if (key.startsWith("/api/ads/meta/campaigns?") || key.includes("/api/campaigns?")) return true;
  // Health/analysis for the campaign board.
  if (key.includes("/api/campaigns/health")) return true;
  return ids.some((id) => id && key.includes(String(id)));
}

/**
 * Revalidate every view an executed action could have changed.
 *
 * Both fields accept a single id or an array, so a card that approved SEVERAL actions in one
 * pass revalidates ONCE for all of them rather than per action — the multi-action card fires
 * a whole batch, and a mutate per row would re-read the same Meta endpoints n times.
 *
 * @param {object} opts
 * @param {?(string|string[])} opts.campaignId parent campaign id(s), from the execute response
 * @param {?(string|string[])} opts.entityId   the entity/entities acted on
 */
export function revalidateAfterAction({ campaignId, entityId } = {}) {
  const ids = [...[].concat(campaignId ?? []), ...[].concat(entityId ?? [])]
    .filter(Boolean)
    .map(String);
  return mutate((key) => touchedByAction(key, ids), undefined, { revalidate: true });
}
