import { isPushedToMeta } from "@/components/features/ads/AdCampaign/CampaignsPage/planStatus";

/**
 * Which campaigns count as DRAFTS — Blot's own, not yet on Meta.
 *
 * A campaign imported from Meta was never a draft here, and a plan that has
 * been pushed now exists in the ad account, so it belongs on the On Meta tab
 * where its live numbers are. The split is derived from the row's own state,
 * so a push relocates it on the next refetch with nothing to toggle.
 */
export const isBlotPlan = (c) => c?.source !== "imported";

export function selectDrafts(campaigns) {
  return (campaigns || []).filter((c) => isBlotPlan(c) && !isPushedToMeta(c));
}

// Per-column value getters for sorting. Last edited falls back through the
// timestamp chain the "Last edited" cell renders, so the sort matches the UI.
export const SORT_VALUES = {
  status: (c) => (c.status || "").toLowerCase(),
  name: (c) => (c.name || "").toLowerCase(),
  plan_updated_at: (c) => c.plan_updated_at || c.updated_at || c.created_at || "",
};

// First click on a column uses its natural direction: newest-first for dates,
// A→Z for text.
export const DEFAULT_SORT_DIR = { plan_updated_at: "desc", status: "asc", name: "asc" };

export function sortDrafts(drafts, sort) {
  const getVal = SORT_VALUES[sort?.key] || SORT_VALUES.plan_updated_at;
  const factor = sort?.dir === "asc" ? 1 : -1;
  return [...drafts].sort((a, b) => {
    const av = getVal(a);
    const bv = getVal(b);
    return av < bv ? -1 * factor : av > bv ? 1 * factor : 0;
  });
}
