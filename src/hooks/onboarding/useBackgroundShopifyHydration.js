"use client";

import { useCallback } from "react";
import useNDJSONStream from "@/hooks/useNDJSONStream";

/**
 * Background Shopify hydration via NDJSON stream.
 * Fetches products, revenue, and traffic from connected Shopify store.
 */
export default function useBackgroundShopifyHydration() {
  const stream = useNDJSONStream("/api/onboarding/shopify-hydrate");

  const startHydration = useCallback(() => {
    stream.start({}, ["assets"]);
  }, [stream.start]);

  return {
    status: stream.status === "streaming" ? "hydrating" : stream.status,
    progress: stream.progress,
    error: stream.error,
    result: stream.result,
    startHydration,
  };
}
