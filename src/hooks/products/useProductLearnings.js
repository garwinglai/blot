"use client";

import useSWR from "swr";
import { applyProductLearnings } from "@/lib/ads/business/applyProductLearnings";

// Avoid hitting the API (and Postgres) with non-UUID values. `products.id` is
// a UUID, but intake product objects can carry a `shopify_product_id`-style
// string id (e.g. "manual-1776316951405") when dbId isn't plumbed through.
// Those would crash the UUID cast on the server side.
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (v) => typeof v === "string" && UUID_PATTERN.test(v);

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
export function useProductLearnings(productId, { projectedCpaCents, breakEvenCpaCents, objective } = {}) {
  const validId = isUuid(productId) ? productId : null;
  const { data: learnings, error, isLoading } = useSWR(
    validId ? ["product-learnings", validId] : null,
    () => fetchLearnings(validId),
    { revalidateOnFocus: false, dedupingInterval: 60000 },
  );

  const applied = learnings?.length
    ? applyProductLearnings(learnings, { projectedCpaCents, breakEvenCpaCents, objective })
    : null;

  return { learnings: learnings || [], applied, error, isLoading };
}
