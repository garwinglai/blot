/**
 * Business language mappings — translate internal ad-ops terminology
 * to plain business language for the plan document UI.
 */

const OBJECTIVE_DISPLAY = {
  SALES: "Drive sales",
  LEADS: "Grow your customer list",
  TRAFFIC: "Get more visitors to your site",
  AWARENESS: "Get your brand noticed",
  ENGAGEMENT: "Boost engagement with your audience",
};

const AUDIENCE_TYPE_DISPLAY = {
  cold: "New potential customers",
  warm: "People who already know your brand",
  lookalike: "People similar to your best customers",
  retargeting: "People who visited your site",
  mixed: "A blend of new and existing audiences",
};

export function getObjectiveDisplay(key) {
  return OBJECTIVE_DISPLAY[key] || key || "";
}

const OBJECTIVE_SHORT = {
  SALES: "Sales",
  LEADS: "Leads",
  TRAFFIC: "Traffic",
  AWARENESS: "Awareness",
  ENGAGEMENT: "Engagement",
  OUTCOME_SALES: "Sales",
  OUTCOME_LEADS: "Leads",
  OUTCOME_TRAFFIC: "Traffic",
  OUTCOME_AWARENESS: "Awareness",
  OUTCOME_ENGAGEMENT: "Engagement",
};

export function getObjectiveShortLabel(key) {
  return OBJECTIVE_SHORT[key] || key || "";
}

export function getAudienceTypeDisplay(key) {
  return AUDIENCE_TYPE_DISPLAY[key] || key || "";
}

export function formatMetricDisplay(key, value) {
  if (key === "target_roas" && value != null && value > 0) {
    return { label: "Return per $1 spent", value: `$${Number(value).toFixed(1)}0 back` };
  }
  if (key === "target_cpa_cents" && value != null && value > 0) {
    return { label: "Cost per customer", value: `$${(value / 100).toFixed(2)}` };
  }
  return null;
}
