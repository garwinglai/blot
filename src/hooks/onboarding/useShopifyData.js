"use client";

import useSWR from "swr";

const fetcher = () => fetch("/api/onboarding/shopify-data").then((r) => r.json());

/**
 * SWR hook for persisted Shopify data (products, revenue, traffic).
 * Only fetches when Shopify is connected.
 */
export default function useShopifyData(isShopifyConnected) {
  return useSWR(isShopifyConnected ? "shopify-data" : null, fetcher, {
    revalidateOnFocus: false,
  });
}
