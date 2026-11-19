/**
 * What the drawn report blocks may judge, read off the same fact sheet the analysis reasoned from.
 *
 * ⚠️ THE BLOCKS USED TO GRADE EVERYTHING THEY COULD DIVIDE. On 197 impressions and 5 leads from 3
 * clicks they printed "Lead rate 166.67%" under Working well and "Leads 250%" in the funnel, while
 * the written read beside them said the lead count could not be trusted. The fact sheet already
 * knew both things: `plausibility` flags counts that contradict each other, and
 * `significance.projection` says when delivery and cost per result become readable. Nothing drawn
 * was listening. This is that one reading, shared, so no block judges what the read refuses to.
 *
 * Two kinds of number, because they settle at different speeds: delivery (impressions, clicks,
 * page views, CPM, click rate) settles on impressions; results (anything counted from the pixel
 * event, and every rate built on it) settle on results and are the half a miscounting event breaks.
 *
 * Pure.
 */

const DELIVERY_STAGES = new Set(["impressions", "clicks", "landing_page_views"]);
const DELIVERY_METRICS = new Set(["cpm", "ctr", "cpc"]);

/**
 * @param {Object} facts - the persisted fact sheet
 * @returns {{deliveryReadable: boolean, resultsReadable: boolean, deliveryDays: number|null,
 *   countsDisagree: string|null}}
 */
export function readTrust(facts) {
  const projection = facts?.significance?.projection || null;
  // No projection means nothing said the data is thin, so judge as before rather than hide.
  const deliveryReadable = projection?.delivery ? projection.delivery.readable !== false : true;
  const economicsReadable = projection?.economics ? projection.economics.readable !== false : true;
  const flag = Array.isArray(facts?.plausibility?.flags) ? facts.plausibility.flags[0] : null;
  const countsDisagree = flag?.what || null;
  return {
    deliveryReadable,
    resultsReadable: economicsReadable && !countsDisagree,
    deliveryDays: typeof projection?.delivery?.days_to_go === "number" ? projection.delivery.days_to_go : null,
    countsDisagree,
  };
}

/** Whether a funnel stage is a delivery count (true) or a result count (false). */
export const isDeliveryStage = (key) => DELIVERY_STAGES.has(key);

/** Whether a benchmark metric is a delivery rate (true) or one built on results (false). */
export const isDeliveryMetric = (key) => DELIVERY_METRICS.has(key);

/** Whether this kind of number may be judged against normal on this fact sheet. */
export function mayJudge(trust, delivery) {
  return delivery ? trust.deliveryReadable : trust.deliveryReadable && trust.resultsReadable;
}
