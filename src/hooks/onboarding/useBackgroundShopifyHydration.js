"use client";

import { useCallback } from "react";
import useNDJSONStream from "@/hooks/useNDJSONStream";

/**
 * Background Shopify hydration via NDJSON stream.
 * Fetches products, revenue, and traffic from connected Shopify store.
 */
export default function useBackgroundShopifyHydration() {
  const stream = useNDJSONStream("/api/onboarding/shopify-hydrate");
  // Destructured so the dep below tracks `start` (stable per url) rather than
  // the stream object, which is a new object every render.
  const { start: startStream } = stream;

  const startHydration = useCallback(() => {
    startStream({}, ["assets"]);
  }, [startStream]);

  return {
    status: stream.status === "streaming" ? "hydrating" : stream.status,
    progress: stream.progress,
    error: stream.error,
    result: stream.result,
    startHydration,
  };
}
