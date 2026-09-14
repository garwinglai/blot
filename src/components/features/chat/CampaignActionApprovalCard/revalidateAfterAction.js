import { mutate } from "swr";

/**
 * What has to be re-read after an action lands on Meta.
 *
 * ⚠️ Matching only the entity acted on is not enough. Pausing an ad or changing an ad set
 * gives an ad or ad set id, but campaign-scoped views are keyed by the CAMPAIGN
 * (`adsets?campaignId=…`, `ads?campaignId=…`). The execute route returns `campaign_id` so
 * those keys revalidate too.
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
