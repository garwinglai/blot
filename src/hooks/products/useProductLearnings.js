"use client";

import useSWR from "swr";
import { applyProductLearnings } from "@/lib/ads/business/applyProductLearnings";

const fetchLearnings = async (productId) => {
  const res = await fetch(`/api/product-learnings?product_id=${encodeURIComponent(productId)}`);
  if (!res.ok) throw new Error("Failed to fetch product learnings");
  const data = await res.json();
  return data.learnings || [];
};

/**
 * Fetch completed product_learnings for a product and apply the same
 * Phase 4C blending helper the server uses at plan-generation time. The
 * expected CPA, suggested angle, and audience priorities here match what the
 * plan brief will end up showing — so the intake budget step can preview them
 * before the plan is even generated.
 *
 * Returns `{ learnings, applied, isLoading }`. All fields null / empty when
 * productId is missing or the fetch fails.
 */
export function useProductLearnings(productId, { breakEvenCpaCents, objective } = {}) {
  const { data: learnings, error, isLoading } = useSWR(
    productId ? ["product-learnings", productId] : null,
    () => fetchLearnings(productId),
    { revalidateOnFocus: false, dedupingInterval: 60000 },
  );

  const applied = learnings?.length
    ? applyProductLearnings(learnings, { breakEvenCpaCents, objective })
    : null;

  return { learnings: learnings || [], applied, error, isLoading };
}
