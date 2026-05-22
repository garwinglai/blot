"use client";

import useSWR from "swr";
import { useCallback } from "react";

/**
 * Hook for reading product reviews + summary.
 *
 * Returns the review_summary JSONB (denormalized for fast 5-star UI
 * access) plus a paginated list of individual reviews. The sync()
 * action is a stub in Phase 1 — POST returns 501 — but the interface
 * is in place so consumers don't need to change when the actual sync
 * service ships.
 *
 * Skips the fetch when productId is non-UUID (e.g.
 * "manual-1776316951405" from intake) to avoid Postgres UUID-cast
 * errors. Same guard as useProductLearnings.
 */

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (v) => typeof v === "string" && UUID_PATTERN.test(v);

async function fetchReviews(productId, { rating, limit, offset } = {}) {
  const qs = new URLSearchParams();
  if (rating) qs.set("rating", String(rating));
  if (limit != null) qs.set("limit", String(limit));
  if (offset != null) qs.set("offset", String(offset));
  const url = `/api/product-reviews/${encodeURIComponent(productId)}${qs.toString() ? `?${qs}` : ""}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error("Failed to fetch product reviews");
  return res.json();
}

/**
 * @param {string} productId - products.id (UUID)
 * @param {object} [options]
 * @param {number} [options.rating] - filter by star rating (1-5)
 * @param {number} [options.limit] - default 50, max 200
 * @param {number} [options.offset] - default 0
 * @returns {{
 *   reviews: Array,
 *   summary: object | null,   // { avg_rating, count, distribution, top_praise_themes, top_complaint_themes, last_synced_at }
 *   count: number,             // total matching reviews (for pagination)
 *   isLoading: boolean,
 *   error: Error | null,
 *   refresh: () => Promise<void>,
 *   sync: () => Promise<{ synced: boolean, message?: string }>,
 * }}
 */
export function useProductReviews(productId, { rating, limit = 50, offset = 0 } = {}) {
  const validId = isUuid(productId) ? productId : null;

  const swrKey = validId
    ? ["product-reviews", validId, rating ?? null, limit, offset]
    : null;

  const { data, error, isLoading, mutate } = useSWR(
    swrKey,
    () => fetchReviews(validId, { rating, limit, offset }),
    { revalidateOnFocus: false, dedupingInterval: 60000 },
  );

  const refresh = useCallback(async () => {
    await mutate();
  }, [mutate]);

  const sync = useCallback(async () => {
    if (!validId) return { synced: false, message: "Invalid product id" };
    try {
      const res = await fetch(`/api/product-reviews/${encodeURIComponent(validId)}`, {
        method: "POST",
      });
      const body = await res.json().catch(() => ({}));
      // Revalidate even on stub response so the UI picks up last_synced_at
      // once the sync service is wired.
      await mutate();
      return {
        synced: !!body.synced,
        message: body.message || body.error || (res.ok ? "ok" : "Failed to sync"),
      };
    } catch (err) {
      return { synced: false, message: err?.message || "Failed to sync" };
    }
  }, [validId, mutate]);

  return {
    reviews: data?.reviews || [],
    summary: data?.summary || null,
    count: data?.count ?? 0,
    isLoading: !!isLoading,
    error: error || null,
    refresh,
    sync,
  };
}
