/**
 * The onboarding step ordering, in one place.
 *
 * The flow renders from this and the admin Users tab reports against it. A
 * second copy of the list is exactly how "they stopped on the paywall" starts
 * being a lie the first time a step is added or dropped.
 *
 * ⚠️ MOST OF THIS FLOW IS NOW SKIPPED, NOT DELETED. Signup moved to the end of
 * onboarding (docs/ONBOARDING-FIRST-PLAN.md): a visitor at /start gives their
 * website, answers the survey and confirms their business BEFORE the account
 * exists, and the claim writes all of it into onboarding_state. Those steps then
 * have nothing left to ask.
 *
 * ⚠️ BUT THEY ARE STILL REACHABLE, AND THAT IS WHY THEY SURVIVE. Someone can
 * still land on /signup with no lead behind them — a stale link, a bookmark, or
 * the deliberate fallback in LeadFlow when the lead store is unavailable. For
 * them this is the only place the website and the survey get asked, and deleting
 * these steps would drop an account into the product with no site on file.
 *
 * A CLAIMED account walks name → paywall. Everyone else — including every
 * account that existed before any of this — walks the original flow, unchanged.
 */

export const NAME_STEP = "your-name";
export const SURVEY_STEPS = ["survey-source", "survey-manager", "survey-budget"];
export const PAYWALL_STEP = "paywall";

/**
 * Which survey answer each step collects, so a step whose answer arrived with
 * the claim can be skipped individually rather than as a block of three.
 * Partial answers are possible: someone can abandon /start halfway.
 */
export const SURVEY_STEP_KEYS = {
  "survey-source": "acquisitionSource",
  "survey-manager": "adsManagedBy",
  "survey-budget": "monthlyAdBudget",
};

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
 * The steps this particular user sees.
 *
 * ⚠️ THE SKIPPING IS GATED ON `claimedFromLead`, NOT ON WHETHER THE ANSWER
 * HAPPENS TO BE PRESENT, AND THAT DISTINCTION IS THE WHOLE SAFETY OF THIS FILE.
 *
 * An earlier version skipped `website-url` whenever `websiteUrl` was set. But
 * the OLD website step sets exactly that field when it is answered — so every
 * account already mid-onboarding would have had the step removed from under
 * them, and their stored `currentStep` would have pointed one place further
 * along than where they actually were. Someone sitting on the name step would
 * have come back to the survey. That is the precise failure this file's own
 * resolveStep comment was written about, reintroduced.
 *
 * `claimedFromLead` is stamped by /api/onboarding/claim and by nothing else, so
 * it is true only for accounts that genuinely answered these questions at
 * /start. Every pre-existing account walks the original flow unchanged, step for
 * step and number for number.
 *
 * For a claimed account:
 *  - `website-url`   — /start took it, and the claim wrote it
 *  - `confirm`       — they confirmed the business on the "is this your website"
 *                      card and again on the industry gate; a third time is the
 *                      "did it lose my work" moment this project exists to avoid
 *  - `survey-*`      — dropped one at a time, per question actually answered,
 *                      because a /start session can be abandoned halfway
 *
 * `shopify-products` is unchanged, and `your-name` + `paywall` are unconditional:
 * Google gives us a name and email signups do not, and the paywall is the last
 * screen on every path.
 */
export function buildSteps(state) {
  const claimed = state?.claimedFromLead === true;
  const steps = [];

  if (!claimed) steps.push("website-url");
  if (state?.shopify?.connected) steps.push("shopify-products");

  // Name comes after the store work: the URL step is the one that has to be
  // effortless, and Shopify's OAuth bounce is no place to interrupt with a form.
  steps.push(NAME_STEP);

  const survey = state?.survey || {};
  steps.push(...SURVEY_STEPS.filter((id) => !claimed || !survey[SURVEY_STEP_KEYS[id]]));

  if (!claimed) steps.push("confirm");

  steps.push(PAYWALL_STEP);
  return steps;
}

/**
 * Where the flow actually lands for a given state.
 *
 * A currentStep stored against an older ordering can land anywhere in the
 * current one. The only landing spot that would actually cost the user something
 * is the paywall, since finishing there writes a brand nobody reviewed — and the
 * industry it carries drives Meta's special_ad_categories. Reaching the paywall
 * legitimately requires "Looks good!", which sets businessConfirmed, so anyone
 * past the review without it is mid-flight from the old numbering and gets put
 * back on the review.
 *
 * ⚠️ THE GUARD ONLY APPLIES WHEN `confirm` IS ACTUALLY IN THE LIST. It is
 * skipped entirely for a claimed account, and indexOf would then return -1 —
 * making confirmStep 0, sending every stored step backwards, and landing on
 * steps[-1], which is undefined. The flow would render nothing at all.
 */
export function resolveStep(state) {
  const steps = buildSteps(state);
  const confirmIndex = steps.indexOf("confirm");
  /**
   * ⚠️ CLAMPED AT BOTH ENDS. The upper bound was always here; the lower one was
   * not, and `|| 1` does not catch a negative because -5 is truthy. A stored
   * currentStep of 0 or below produced steps[-1] — undefined — and the flow
   * rendered an onboarding screen with nothing on it and no way forward.
   * Pre-existing; found by the "always resolves to a real step" test.
   */
  const storedStep = Math.min(Math.max(1, state?.currentStep || 1), steps.length);

  const needsReview = confirmIndex >= 0 && !state?.businessConfirmed;
  const currentStep = needsReview && storedStep > confirmIndex + 1 ? confirmIndex + 1 : storedStep;

  return { steps, currentStep, currentStepId: steps[currentStep - 1] };
}
