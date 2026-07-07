"use client";

import useSWR from "swr";

const fetcher = (url) => fetch(url).then((r) => (r.ok ? r.json() : { prior_learnings: null }));

/**
 * usePriorKnowledge(productId, objective)
 *
 * The curated prior-knowledge object for a product (or null). Powers the plan
 * brief's "what this product has done before" disclosure. Skips the fetch
 * entirely when there's no productId (new products render nothing).
 */
export function usePriorKnowledge(productId, objective = null) {
  const key = productId
    ? `/api/prior-knowledge?product_id=${encodeURIComponent(productId)}${objective ? `&objective=${encodeURIComponent(objective)}` : ""}`
    : null;
  const { data } = useSWR(key, fetcher, { revalidateOnFocus: false });
  return data?.prior_learnings ?? null;
}
