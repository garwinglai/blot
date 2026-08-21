/**
 * What counts as a "result" on a Meta insights row — and what to call it.
 *
 * ⚠️ FOUR COPIES OF THIS DISAGREED, AND TWO OF THEM INFLATED. They summed every
 * action whose type CONTAINED a keyword, so a campaign with 8 link_clicks and 3
 * landing_page_views — which Meta also reports as 3 omni_landing_page_view —
 * counted 14. It then printed that under the word "Leads" (more leads than it
 * had clicks), divided spend by it for a $2.05 cost per lead, and rated that
 * 97% better than the industry benchmark. The campaign had converted nobody.
 *
 * Two rules, everywhere:
 *   1. EXACT action_type match, first alias present, NEVER summed across
 *      aliases. Meta reports one conversion under several names, so summing
 *      them multiplies it.
 *   2. THE LABEL FOLLOWS THE DATA. The objective picks which tier is the
 *      result, so a leads campaign with no leads reports 0 leads — it never
 *      falls through and reports its click count instead.
 */

// `one` is the singular used in per-unit labels ("Cost/lead"), which no amount
// of trimming an "s" gets right across "Purchases" and "Landing views".
const TIER = {
  purchases: { label: "Purchases", one: "purchase", types: ["purchase", "omni_purchase"] },
  // Website pixel leads, on-Meta instant-form leads, and the bare aggregate.
  leads: {
    label: "Leads",
    one: "lead",
    types: ["lead", "onsite_conversion.lead_grouped", "offsite_conversion.fb_pixel_lead"],
  },
  registrations: { label: "Registrations", one: "registration", types: ["complete_registration"] },
  subscriptions: { label: "Subscriptions", one: "subscription", types: ["subscribe"] },
  installs: { label: "Installs", one: "install", types: ["mobile_app_install", "app_install"] },
  linkClicks: { label: "Link clicks", one: "link click", types: ["link_click"] },
  landingViews: { label: "Landing views", one: "landing view", types: ["landing_page_view"] },
};

/**
 * Which tiers may BE the result for each objective family, in priority order.
 * A family never falls through to a cheaper tier than its label promises —
 * that fall-through is what turned clicks into leads. Awareness and engagement
 * have no conversion result at all, so they report none rather than borrow one.
 */
const FAMILY_TIERS = {
  sales: ["purchases"],
  leads: ["leads", "registrations", "subscriptions"],
  traffic: ["linkClicks", "landingViews"],
  awareness: [],
  engagement: [],
  app: ["installs", "purchases"],
  default: ["purchases", "leads", "registrations", "subscriptions"],
};

/**
 * Meta's objective label, folded into one of seven families. Matches on
 * substrings so both the current Ads Manager wording ("Sales", "Leads") and the
 * legacy pre-ODAX spellings ("Conversions", "Lead Generation") land in the same
 * bucket. Every surface that varies by objective classifies through this one
 * function — the labels drift, the families don't.
 */
export function objectiveFamily(objective) {
  const s = (objective || "").toLowerCase();
  if (/sale|conversion|purchase|ecommerce|catalog/.test(s)) return "sales";
  if (/lead/.test(s)) return "leads";
  if (/traffic|link|visit/.test(s)) return "traffic";
  if (/awareness|reach|brand/.test(s)) return "awareness";
  if (/engage/.test(s)) return "engagement";
  if (/app|install/.test(s)) return "app";
  return "default";
}

/** Value of ONE action type. Exact match only — never a substring. */
export function actionValue(actions, type) {
  if (!Array.isArray(actions)) return 0;
  const hit = actions.find((a) => a.action_type === type);
  return hit ? parseInt(hit.value || 0, 10) : 0;
}

/**
 * The row's result under this objective.
 *
 * @returns {{ count: number, label: string, actionType: string|null }} — count
 *   is 0 (not null) when the objective's tiers produced nothing, which is a
 *   real answer and the one worth showing. actionType is the alias the count
 *   came from, so a cost-per-result can anchor to the same one.
 */
export function resultForRow(actions, objective) {
  const family = objectiveFamily(objective);
  const tiers = FAMILY_TIERS[family] ?? FAMILY_TIERS.default;
  for (const key of tiers) {
    for (const type of TIER[key].types) {
      const count = actionValue(actions, type);
      if (count > 0) return { count, label: TIER[key].label, actionType: type };
    }
  }
  return { count: 0, label: resultLabel(objective), actionType: null };
}

/** Every tier key, in funnel order — clicks and views first, outcomes last. */
export const FUNNEL_ORDER = [
  "linkClicks",
  "landingViews",
  "installs",
  "registrations",
  "subscriptions",
  "leads",
  "purchases",
];

/** What one tier is called. */
export function tierLabel(key) {
  return TIER[key]?.label ?? "Results";
}

/** The singular, for per-unit labels: "Cost/lead", not "Cost/leads". */
export function tierUnit(key) {
  return TIER[key]?.one ?? "result";
}

/** One tier's value on a row: first alias present, never summed. */
export function tierValue(actions, key) {
  const tier = TIER[key];
  if (!tier) return 0;
  for (const type of tier.types) {
    const v = actionValue(actions, type);
    if (v > 0) return { count: v, actionType: type }.count;
  }
  return 0;
}

/** The action type a tier's value came from, so a cost can anchor to it. */
export function tierActionType(actions, key) {
  const tier = TIER[key];
  if (!tier) return null;
  return tier.types.find((type) => actionValue(actions, type) > 0) ?? null;
}

/**
 * The tier this objective is FOR — its result, whether or not any arrived.
 * An unknown objective returns null rather than guessing: pinning "Purchases"
 * onto a lead-gen campaign because we could not read its objective would be
 * the same mislabel this module exists to prevent.
 */
export function primaryTierKey(objective) {
  if (!objective) return null;
  const tiers = FAMILY_TIERS[objectiveFamily(objective)] ?? FAMILY_TIERS.default;
  return tiers[0] ?? null;
}

/** What this objective's result is CALLED, with or without any data yet. */
export function resultLabel(objective) {
  const tiers = FAMILY_TIERS[objectiveFamily(objective)] ?? FAMILY_TIERS.default;
  return tiers.length ? TIER[tiers[0]].label : "Results";
}
