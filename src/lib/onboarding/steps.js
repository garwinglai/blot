/**
 * The onboarding step ordering, in one place.
 *
 * The flow renders from this and the admin Users tab reports against it. A
 * second copy of the list is exactly how "they stopped on the paywall" starts
 * being a lie the first time a step is added or dropped.
 */

export const NAME_STEP = "your-name";
export const SURVEY_STEPS = ["survey-source", "survey-manager", "survey-budget"];
export const PAYWALL_STEP = "paywall";

// The setup progress bar counts only real setup work. The survey carries its
// own "Question N of 3" counter and the paywall carries none, so neither may
// inflate the denominator the user was shown on step 1.
export const SETUP_STEPS = new Set(["website-url", "shopify-products", NAME_STEP, "confirm"]);

/** Plain-language names, for anywhere a step is reported rather than rendered. */
export const STEP_LABELS = {
  "website-url": "Website",
  "shopify-products": "Shopify products",
  "your-name": "Name",
  "survey-source": "Survey: how they found us",
  "survey-manager": "Survey: who runs their ads",
  "survey-budget": "Survey: monthly ad budget",
  confirm: "Brand review",
  paywall: "Paywall",
};

/**
 * The steps this particular user sees. Only the Shopify step is conditional —
 * a user who never connected a store never had one, so their step 6 is the
 * paywall while a Shopify user's step 6 is the brand review.
 */
export function buildSteps(state) {
  const steps = ["website-url"];
  if (state?.shopify?.connected) {
    steps.push("shopify-products");
  }
  // Name comes after the store work: the URL step is the one that has to be
  // effortless, and Shopify's OAuth bounce is no place to interrupt with a form.
  steps.push(NAME_STEP, ...SURVEY_STEPS, "confirm", PAYWALL_STEP);
  return steps;
}

/**
 * Where the flow actually lands for a given state.
 *
 * A currentStep stored against the old ordering (Meta step present, survey
 * last) can land anywhere in the new one. The only landing spot that would
 * actually cost the user something is the paywall, since finishing there
 * writes a brand nobody reviewed — and the industry it carries drives Meta's
 * special_ad_categories. Reaching the paywall legitimately requires "Looks
 * good!", which sets businessConfirmed, so anyone past the review without it
 * is mid-flight from the old numbering and gets put back on the review.
 * Never fires for a user who started on the current flow.
 */
export function resolveStep(state) {
  const steps = buildSteps(state);
  const confirmStep = steps.indexOf("confirm") + 1;
  const storedStep = Math.min(state?.currentStep || 1, steps.length);
  const currentStep =
    !state?.businessConfirmed && storedStep > confirmStep ? confirmStep : storedStep;

  return { steps, currentStep, currentStepId: steps[currentStep - 1] };
}
