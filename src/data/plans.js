/**
 * Plan definitions — single source of truth for pricing, limits, and Stripe IDs.
 * Changing values here propagates everywhere (billing UI, rate limiting, checkout).
 *
 * Daily token caps are placeholders — tune before launch.
 */

export const PLANS = {
  free_trial_week: {
    id: "free_trial_week",
    name: "1-Week Trial",
    description: "7 days of medium daily usage — explore everything Blot can do.",
    price: 0,
    stripePriceId: null, // trial-only, charged via convertsTo plan
    trialDays: 7,
    dailyTokenCap: 15000,
    convertsTo: "starter",
    requiresCreditCard: true,
    isTrialPlan: true,
  },

  free_trial_2mo: {
    id: "free_trial_2mo",
    name: "2-Month Trial",
    description: "60 days at a lighter pace — take your time getting started.",
    price: 0,
    stripePriceId: null,
    trialDays: 60,
    dailyTokenCap: 5000,
    convertsTo: "starter",
    requiresCreditCard: true,
    isTrialPlan: true,
  },

  starter: {
    id: "starter",
    name: "Starter",
    description: "For solo marketers getting started.",
    price: 14,
    stripePriceId: process.env.NEXT_PUBLIC_STRIPE_STARTER_PRICE_ID || "",
    trialDays: 0,
    dailyTokenCap: 25000,
    convertsTo: null,
    requiresCreditCard: true,
    isTrialPlan: false,
  },

  pro: {
    id: "pro",
    name: "Pro",
    description: "For power users and growing teams.",
    price: 28,
    stripePriceId: process.env.NEXT_PUBLIC_STRIPE_PRO_PRICE_ID || "",
    trialDays: 0,
    dailyTokenCap: 75000,
    convertsTo: null,
    requiresCreditCard: true,
    isTrialPlan: false,
  },
};

/** Get plan by ID, with fallback to starter */
export function getPlan(planId) {
  return PLANS[planId] || PLANS.starter;
}

/** Get the daily token cap for a given plan ID */
export function getDailyTokenCap(planId) {
  return PLANS[planId]?.dailyTokenCap ?? PLANS.starter.dailyTokenCap;
}

/** All selectable plans (for plan picker UI) */
export function getSelectablePlans() {
  return Object.values(PLANS);
}

/** Only paid plans (for upgrade prompts in the cap modal) */
export function getPaidPlans() {
  return Object.values(PLANS).filter((p) => !p.isTrialPlan);
}
