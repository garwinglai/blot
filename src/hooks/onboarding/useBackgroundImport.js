"use client";

import { useCallback } from "react";
import useNDJSONStream from "@/hooks/useNDJSONStream";

/**
 * Background brand-kit import via NDJSON stream.
 * Thin wrapper around useNDJSONStream for /api/brand-kit/import.
 *
 * classifiedImages: array of { url, category, description, fileName }
 *   — populated during import when Firecrawl finds product/lifestyle images.
 *   — used by SelectScrapedImagesStep for user selection before saving to assets.
 */
export default function useBackgroundImport() {
  const stream = useNDJSONStream("/api/brand-kit/import");

  const startImport = useCallback((url, options = {}) => {
    // Don't restart if already running or completed
    if (stream.status === "streaming" || stream.status === "done") return;
    stream.start(
      { url, ...options },
      ["brand-kit", "assets"],
    );
  }, [stream.start, stream.status]);

  // Extract classified images from the custom event
  const classifiedImages = stream.events?.classified_images?.images || [];

  return {
    status: stream.status === "streaming" ? "importing" : stream.status,
    progress: stream.progress,
    error: stream.error,
    result: stream.result,
    classifiedImages,
    startImport,
  };
}
