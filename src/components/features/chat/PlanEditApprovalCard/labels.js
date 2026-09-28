/**
 * What the plan-edit card calls each field and value, in the owner's words. Shared by the
 * rows and the notes so one field never reads two ways in one card.
 */

/** What Meta optimizes for, as a result the owner would count. */
export const EVENT_LABELS = {
  PURCHASE: "Purchases",
  LEAD: "Leads",
  COMPLETE_REGISTRATION: "Sign-ups",
  START_TRIAL: "Trials started",
  SUBSCRIBE: "Subscriptions",
  ADD_TO_CART: "Add to carts",
  INITIATE_CHECKOUT: "Checkouts",
  VIEW_CONTENT: "Product views",
  LANDING_PAGE_VIEW: "Landing page views",
  LINK_CLICK: "Link clicks",
  CONTACT: "Contacts",
  SCHEDULE: "Bookings",
};

export const eventLabel = (value) => EVENT_LABELS[value] || String(value || "").replace(/_/g, " ").toLowerCase();

export const FIELD_LABELS = {
  budget_cents: "Budget",
  budget_period: "Budget period",
  "schedule.duration_days": "Duration",
  "schedule.start_date": "Start date",
  "schedule.end_date": "End date",
  objective: "Objective",
  "audience.type": "Audience type",
  "audience.description": "Audience",
  "success_metrics.target_roas": "Target ROAS",
  "success_metrics.target_cpa_cents": "Target cost per result",
  "success_metrics.kpis": "KPIs",
  margin_percent: "Profit margin",
  product_focus: "Product",
  campaign_name: "Campaign name",
  price_cents: "Unit price",
  aov_cents: "Average order value",
  region: "Region",
  optimization_event: "Optimize for",
  test_angles: "Angles",
  test_ads: "Ads tested",
  add_ad_set: "New ad set",
  set_ad_set_count: "Ad sets",
  ad_set_count: "Ad sets",
  ad_count: "Ads",
  budget_control: "Budget control",
  bid_strategy: "Bid strategy",
  lead_conversion_location: "Where leads go",
  spend_cap_cents: "Spend cap",
  adset_optimization_event: "Optimize for",
  adset_budget: "Budget",
  adset_audience: "Audience",
  adset_interests: "Interests",
  adset_geo: "Region",
  adset_destination: "Destination",
  adset_placements: "Placements",
  adset_languages: "Languages",
  adset_attribution: "Attribution window",
  adset_dayparting: "Ad schedule",
  adset_custom_audiences: "Custom audiences",
  adset_name: "Name",
};

export const fieldLabel = (field) => {
  const known = FIELD_LABELS[field];
  if (known) return known;
  const words = String(field || "").replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
};
