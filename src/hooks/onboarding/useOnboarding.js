"use client";

import useSWR from "swr";

const DEFAULT_STATE = {
  currentStep: 1,
  shopify: { connected: false, shopDomain: null, skipped: false },
  websiteUrl: null,
  businessConfirmed: false,
  // Their own name — prefilled from Google when there is one.
  name: { first: null, last: null },
  // Onboarding survey questions — see lib/onboarding/surveyOptions.js
  survey: {
    acquisitionSource: null,
    acquisitionSourceOther: null,
    adsManagedBy: null,
    monthlyAdBudget: null,
  },
};

const fetchOnboardingStatus = async () => {
  const res = await fetch("/api/onboarding/status");
  if (!res.ok) throw new Error("Failed to fetch onboarding status");
  return res.json();
};

export function useOnboarding() {
  const { data, isLoading, error, mutate } = useSWR(
    "onboarding-status",
    fetchOnboardingStatus,
    { revalidateOnFocus: false, dedupingInterval: 30000 }
  );

  const state = data?.onboarding_state ?? DEFAULT_STATE;
  const completed = data?.onboarding_completed ?? false;

  const updateState = async (updates) => {
    const newState = { ...state, ...updates };
    // Optimistic update
    mutate({ ...data, onboarding_state: newState }, false);
    try {
      const res = await fetch("/api/onboarding/state", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ onboarding_state: newState }),
      });
      if (!res.ok) {
        console.error("[useOnboarding] State save failed, revalidating");
        mutate();
      }
    } catch (e) {
      console.error("[useOnboarding] State save error:", e.message);
      mutate();
    }
    return newState;
  };

  const completeOnboarding = async () => {
    await fetch("/api/onboarding/complete", { method: "POST" });
    mutate({ ...data, onboarding_completed: true }, false);
  };

  return {
    state,
    completed,
    loading: isLoading,
    error,
    updateState,
    completeOnboarding,
    refetch: mutate,
    DEFAULT_STATE,
  };
}
