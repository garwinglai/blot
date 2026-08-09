"use client";

import { useCallback, useRef } from "react";
import useNDJSONStream from "@/hooks/useNDJSONStream";

/**
 * Background brand-kit import via NDJSON stream.
 * Thin wrapper around useNDJSONStream for /api/brand-kit/import.
 *
 * classifiedImages: array of { url, category, description, fileName }
 *   — populated during import when Firecrawl finds product/lifestyle images.
 */
export default function useBackgroundImport() {
  const stream = useNDJSONStream("/api/brand-kit/import");
  // Destructured so deps below track `start` (stable per url) and `status`
  // rather than the stream object, which is a new object every render.
  const { start: startStream, status: streamStatus } = stream;
  // Track the URL of the in-flight (or most recently completed) import. We
  // no-op same-URL re-entries (so navigating back-then-forward doesn't restart
  // a finished crawl) but a different URL — including a Shopify→website swap
  // or vice versa — must restart so the new site's brand kit + product images
  // overwrite the stale ones.
  const lastUrlRef = useRef(null);
  const lastOptionsRef = useRef(null);

  const startImport = useCallback((url, options = {}) => {
    const sameUrl = lastUrlRef.current === url;
    const sameOptions = JSON.stringify(lastOptionsRef.current || {}) === JSON.stringify(options);
    const inFlightOrDone = streamStatus === "streaming" || streamStatus === "done";
    // No-op if the user is re-entering with identical inputs. Otherwise abort
    // any in-flight crawl and start fresh for the new URL/options.
    if (sameUrl && sameOptions && inFlightOrDone) return;
    lastUrlRef.current = url;
    lastOptionsRef.current = options;
    startStream(
      { url, ...options },
      ["brand-kit", "assets"],
    );
  }, [startStream, streamStatus]);

  // Explicit user-triggered retry. Always restarts (unless mid-flight) — used
  // by the "Try again" button when the crawl finished with no images.
  const restartImport = useCallback((url, options = {}) => {
    if (streamStatus === "streaming") return;
    lastUrlRef.current = url;
    lastOptionsRef.current = options;
    startStream(
      { url, ...options },
      ["brand-kit", "assets"],
    );
  }, [startStream, streamStatus]);

  // Extract classified images from the custom event
  const classifiedImages = stream.events?.classified_images?.images || [];

  return {
    status: stream.status === "streaming" ? "importing" : stream.status,
    progress: stream.progress,
    error: stream.error,
    result: stream.result,
    classifiedImages,
    startImport,
    restartImport,
  };
}
