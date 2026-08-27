/**
 * The campaign objectives Blot offers, in one place.
 *
 * Read by the objective step of campaign creation AND by the objective editor
 * inside an open draft. They were two lists; a choice offered at creation that
 * cannot be re-selected later (or the reverse) is a bug that only shows up
 * weeks after either list is edited.
 *
 * ⚠️ APP PROMOTION IS DELIBERATELY ABSENT. guardrails/supportedObjectives.js
 * rejects OUTCOME_APP_PROMOTION, so offering it here would walk the user
 * through a whole campaign the push then refuses. Add it back HERE only when
 * that guardrail lets it through.
 *
 * `goodFor` mirrors Meta's own framing for the same objective, so someone who
 * has used Ads Manager recognises what they are picking.
 */
export const OBJECTIVE_OPTIONS = [
  {
    key: "OUTCOME_SALES",
    label: "Sales",
    heading: "Sales",
    body: "Find the people most likely to buy. Meta optimizes delivery toward a purchase on your site, so it needs a pixel that reports one.",
    goodFor: ["Purchases", "Add to cart", "Catalog sales"],
  },
  {
    key: "OUTCOME_LEADS",
    label: "Leads",
    heading: "Leads",
    body: "Collect contact details, either through a form inside the ad or on your own site. Needs a pixel when leads land on your site.",
    goodFor: ["Instant forms", "Website leads", "Messages"],
  },
  {
    key: "OUTCOME_TRAFFIC",
    label: "Traffic",
    heading: "Traffic",
    body: "Send the most people to a page for the money. Meta optimizes for the click, not for what happens after it, so judge this one on cost per visit.",
    goodFor: ["Link clicks", "Landing page views"],
  },
  {
    key: "OUTCOME_AWARENESS",
    label: "Awareness",
    heading: "Awareness",
    body: "Show your ads to the most people who will remember them. There is no conversion to optimize toward, so this is measured in reach, not sales.",
    goodFor: ["Reach", "Brand awareness", "Video views"],
  },
  {
    key: "OUTCOME_ENGAGEMENT",
    label: "Engagement",
    heading: "Engagement",
    body: "Get more interaction on the ad itself. Useful for warming an audience you will retarget later, not for driving revenue directly.",
    goodFor: ["Post engagement", "Video views", "Messages"],
  },
];

/** ChoiceModal-shaped options. Same list, shaped for the picker. */
export function objectiveChoices() {
  return OBJECTIVE_OPTIONS.map((o) => ({
    key: o.key,
    label: o.label,
    detail: { heading: o.heading, body: o.body, goodFor: o.goodFor },
  }));
}

// No objectiveLabel here on purpose — naming.js already owns display names for
// the whole hierarchy. Two label functions is how a settings row and a campaign
// name end up disagreeing about what the same campaign is for.
