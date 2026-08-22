/**
 * Where a user got to in onboarding, in the same terms they saw.
 *
 * Reads the ordering from lib/onboarding/steps.js rather than restating it, so
 * "stopped on the paywall" stays true after the flow changes. Pure — hand it a
 * user_profiles row.
 */

import { resolveStep, STEP_LABELS } from "@/lib/onboarding/steps";
import {
  ACQUISITION_SOURCES,
  ADS_MANAGED_BY,
  MONTHLY_AD_BUDGETS,
} from "@/lib/onboarding/surveyOptions";

const labelFor = (options, value) =>
  value ? options.find((o) => o.value === value)?.label || value : null;

export function describeOnboarding(profile) {
  const state = profile?.onboarding_state || null;
  const done = Boolean(profile?.onboarding_completed);
  const { steps, currentStep, currentStepId } = resolveStep(state || {});

  // Nothing saved at all: they signed in and never typed a URL. Distinct from
  // sitting on step 1, which means they saw it and left it.
  const started = Boolean(state && (state.websiteUrl || (state.currentStep || 1) > 1));

  const trail = steps.map((id, i) => ({
    id,
    label: STEP_LABELS[id] || id,
    // A completed account is done everywhere, whatever step it stopped counting on.
    status: done || i < currentStep - 1 ? "done" : i === currentStep - 1 ? "current" : "todo",
  }));

  const survey = state?.survey || {};

  return {
    done,
    started,
    stepId: done ? null : currentStepId,
    stepIndex: currentStep,
    totalSteps: steps.length,
    // What to show in a column: the finish line, the step they're parked on, or
    // that they never began.
    label: done
      ? "Completed"
      : !started
        ? "Never started"
        : STEP_LABELS[currentStepId] || currentStepId,
    completedAt: profile?.onboarding_completed_at || null,
    trail,
    websiteUrl: state?.websiteUrl || null,
    businessConfirmed: Boolean(state?.businessConfirmed),
    shopify: {
      connected: Boolean(state?.shopify?.connected),
      skipped: Boolean(state?.shopify?.skipped),
      shopDomain: state?.shopify?.shopDomain || null,
    },
    survey: {
      acquisitionSource:
        labelFor(ACQUISITION_SOURCES, survey.acquisitionSource) || null,
      acquisitionSourceOther: survey.acquisitionSourceOther || null,
      adsManagedBy: labelFor(ADS_MANAGED_BY, survey.adsManagedBy),
      monthlyAdBudget: labelFor(MONTHLY_AD_BUDGETS, survey.monthlyAdBudget),
    },
  };
}
