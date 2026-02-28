/**
 * Funnel state machine — tracks/pauses/resumes the campaign creation funnel.
 * Ensures off-topic detours mid-funnel don't destroy intake progress.
 *
 * @typedef {"active"|"paused"} FunnelStatus
 * @typedef {"budget"|"brand_kit"|"audience_type"|"product_images"|"complete"} FunnelStep
 * @typedef {{ status: FunnelStatus, currentStep: FunnelStep, nextStep: FunnelStep, pausedAt: number|null }} FunnelState
 */

const FUNNEL_INTENTS = new Set([
  "campaign_creation",
  "soft_campaign",
]);

const RESUME_PATTERNS = [
  /\blet'?s\s+continue\b/i,
  /\bok\s+(go|continue|proceed)\b/i,
  /\bback\s+to\s+(the\s+)?campaign\b/i,
  /\bwhere\s+were\s+we\b/i,
  /\bkeep\s+going\b/i,
  /\bresume\b/i,
  /\bpick\s+up\b/i,
  /\bcontinue\s+with\s+(the\s+)?(campaign|setup|ads?)\b/i,
  /\bready\s+to\s+(continue|proceed|go)\b/i,
  /^(yes|yep|yeah|yup|sure|ok|okay|go ahead|do it|proceed)\s*\.?$/i,
];

/**
 * Determine if user is returning to a paused funnel.
 * @param {string} content - Current user message
 * @param {FunnelState|null} funnelState
 * @returns {boolean}
 */
export function isReturningToFunnel(content, funnelState) {
  if (!funnelState || funnelState.status !== "paused") return false;
  if (!content) return false;
  const text = content.toLowerCase().trim();
  return RESUME_PATTERNS.some((p) => p.test(text));
}

/**
 * Derive the current funnel step from intake state.
 * @param {Object} intakeState
 * @returns {FunnelStep}
 */
function deriveFunnelStep(intakeState) {
  if (!intakeState?.budgetCents || intakeState.budgetCents <= 0) return "budget";
  if (!intakeState?.brandKit) return "brand_kit";
  if (!intakeState?.audienceType) return "audience_type";
  const hasProducts = ((intakeState.productImages?.length ?? 0) > 0 && intakeState.productImagesConfirmed) || intakeState.hasNoImages;
  if (!hasProducts) return "product_images";
  return "complete";
}

/**
 * Derive the next step after current.
 * @param {FunnelStep} currentStep
 * @returns {FunnelStep}
 */
const STEP_ORDER = ["budget", "brand_kit", "audience_type", "product_images", "complete"];
function nextStepAfter(currentStep) {
  const idx = STEP_ORDER.indexOf(currentStep);
  return idx >= 0 && idx < STEP_ORDER.length - 1 ? STEP_ORDER[idx + 1] : "complete";
}

/**
 * Update funnel state based on intent and context.
 *
 * @param {Object} params
 * @param {string} params.intent - Detected intent
 * @param {FunnelState|null} params.currentFunnelState - Existing funnel state from metadata
 * @param {Object} params.intakeState - Current intake state (budget, brandKit, audienceType, etc.)
 * @param {string} params.content - Current user message
 * @returns {FunnelState|null} Updated funnel state, or null if no funnel active
 */
export function updateFunnelState({ intent, currentFunnelState, intakeState, content }) {
  const currentStep = deriveFunnelStep(intakeState);
  const nextStep = nextStepAfter(currentStep);

  // User returning to paused funnel
  if (currentFunnelState?.status === "paused" && isReturningToFunnel(content, currentFunnelState)) {
    return {
      status: "active",
      currentStep: currentFunnelState.currentStep,
      nextStep: currentFunnelState.nextStep,
      pausedAt: null,
    };
  }

  // Campaign creation intent with budget → activate funnel
  if (intent === "campaign_creation" && intakeState?.budgetCents > 0) {
    return {
      status: "active",
      currentStep,
      nextStep,
      pausedAt: null,
    };
  }

  // Active funnel + non-campaign intent → pause
  if (currentFunnelState?.status === "active" && !FUNNEL_INTENTS.has(intent)) {
    return {
      status: "paused",
      currentStep,
      nextStep,
      pausedAt: Date.now(),
    };
  }

  // Active funnel + campaign intent → update steps
  if (currentFunnelState?.status === "active" && FUNNEL_INTENTS.has(intent)) {
    return {
      status: "active",
      currentStep,
      nextStep,
      pausedAt: null,
    };
  }

  // No funnel active and non-campaign intent → stay null
  return currentFunnelState || null;
}
