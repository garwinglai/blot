import { getCampaignsFromPlan } from "@/lib/ads/draft/getCampaignsFromPlan";

/**
 * Resolve which customer_lists row a plan is using.
 *
 * Walks the plan's ad sets, collects every Meta audience id referenced via
 * `custom_audiences` (positive targeting) and `excluded_custom_audiences`
 * (negative targeting), and matches against the user's customer_lists rows
 * by the three Meta-audience-id columns (past_customers_audience_id,
 * value_based_audience_id, lookalike_audience_id).
 *
 * Used by the pre-launch audience check row in the builder's footer to know which
 * list to recheck. Plans don't carry the customer_lists.id directly — only
 * Meta audience ids — so this mapping has to happen at render time against
 * the live customer_lists cache.
 *
 * Role priority: a list that's used in custom_audiences (the plan targets
 * it as a retention ad set) wins over a list that's only excluded — the
 * recheck row is more interesting when the audience is doing structural
 * work for the plan, not just sitting on the exclusion list.
 *
 * Returns null when:
 *   - the plan has no audience refs at all (cold prospecting)
 *   - the plan references a Meta audience id that no longer maps to any
 *     customer_lists row (list was deleted post-plan-generation)
 *
 * Both null cases hide the pre-launch check row, which is the right UX.
 *
 * @param {Object|null} planData
 * @param {Array<Object>} customerLists - rows from useCustomerLists()
 * @returns {{ list: Object, role: "retention"|"exclusion_only" } | null}
 */
export function resolveListFromPlan(planData, customerLists) {
  if (!planData || !Array.isArray(customerLists) || customerLists.length === 0) {
    return null;
  }

  const customIds = new Set();
  const excludedIds = new Set();
  const campaigns = getCampaignsFromPlan(planData);
  for (const c of campaigns) {
    for (const adSet of c.ad_sets || []) {
      const t = adSet?.targeting || {};
      for (const a of t.custom_audiences || []) {
        if (a?.id) customIds.add(String(a.id));
      }
      for (const a of t.excluded_custom_audiences || []) {
        if (a?.id) excludedIds.add(String(a.id));
      }
    }
  }

  if (customIds.size === 0 && excludedIds.size === 0) return null;

  // Index every customer_list's Meta audience ids → row. A single list can
  // surface as up to three different Meta ids (raw / value-based / lookalike).
  const index = new Map();
  for (const list of customerLists) {
    for (const id of [
      list.past_customers_audience_id,
      list.value_based_audience_id,
      list.lookalike_audience_id,
    ]) {
      if (id) index.set(String(id), list);
    }
  }

  // Retention beats exclusion.
  for (const id of customIds) {
    const list = index.get(id);
    if (list) return { list, role: "retention" };
  }
  for (const id of excludedIds) {
    const list = index.get(id);
    if (list) return { list, role: "exclusion_only" };
  }

  return null;
}
