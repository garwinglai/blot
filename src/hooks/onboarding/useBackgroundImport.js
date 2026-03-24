"use client";

import { useCallback } from "react";
import useNDJSONStream from "@/hooks/useNDJSONStream";

/**
 * Background brand-kit import via NDJSON stream.
 * Thin wrapper around useNDJSONStream for /api/brand-kit/import.
 */
export default function useBackgroundImport() {
  const stream = useNDJSONStream("/api/brand-kit/import");

  const startImport = useCallback((url, options = {}) => {
    stream.start(
      { url, ...options },
      ["brand-kit", "assets"],
    );
  }, [stream.start]);

  return {
    status: stream.status === "streaming" ? "importing" : stream.status,
    progress: stream.progress,
    error: stream.error,
    result: stream.result,
    startImport,
  };
}
