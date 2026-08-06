"use client";

import useSWR from "swr";

const fetchReviewPrompt = async () => {
  const res = await fetch("/api/review-prompt");
  if (!res.ok) return { eligible: false };
  return res.json();
};

/**
 * Whether to show the in-app testimonial card, plus submit and dismiss.
 *
 * Both mount points (chat and the campaign page) share this one SWR key, so a
 * submit or dismiss on either surface clears the card on the other without a
 * refetch race.
 */
export function useReviewPrompt() {
  const { data, isLoading, mutate } = useSWR("review-prompt", fetchReviewPrompt, {
    revalidateOnFocus: false,
    dedupingInterval: 60000,
  });

  const prompt = data || { eligible: false };

  const submit = async ({ rating, body, consentPublic }) => {
    const res = await fetch("/api/review-prompt", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rating, body, consentPublic }),
    });
    const result = await res.json().catch(() => ({}));
    if (!res.ok) return { success: false, error: result.error || "Couldn't save that" };

    mutate({ ...prompt, eligible: false }, false);
    return { success: true, granted: result.granted || 0 };
  };

  const dismiss = async () => {
    mutate({ ...prompt, eligible: false }, false);
    await fetch("/api/review-prompt/dismiss", { method: "POST" });
  };

  return {
    isEligible: !!prompt.eligible,
    credits: prompt.credits || 0,
    triggerReason: prompt.triggerReason || null,
    isLoading,
    submit,
    dismiss,
  };
}
