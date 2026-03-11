"use client";

import useSWR from "swr";

const fetcher = (url) => fetch(url).then((r) => r.json());

/**
 * Hook for the current user's subscription status.
 * Returns plan, status, trial info, and daily token cap.
 */
export function useSubscription() {
  const { data, isLoading, error, mutate } = useSWR(
    "/api/billing/status",
    fetcher,
    { revalidateOnFocus: false, dedupingInterval: 30000 }
  );

  return {
    plan: data?.plan || "free_trial_week",
    subscriptionPlan: data?.subscriptionPlan || "free_trial_week",
    status: data?.status || "free",
    dailyTokenCap: data?.dailyTokenCap || 0,
    trialPlan: data?.trialPlan || null,
    trialEndsAt: data?.trialEndsAt || null,
    trialStartedAt: data?.trialStartedAt || null,
    hasStripeCustomer: data?.hasStripeCustomer || false,
    isTrialing: data?.status === "trialing",
    isActive: data?.status === "active",
    isPastDue: data?.status === "past_due",
    isCanceled: data?.status === "canceled",
    loading: isLoading,
    error,
    refetch: mutate,
  };
}
