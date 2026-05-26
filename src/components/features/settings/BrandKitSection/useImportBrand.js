import { useState, useRef, useEffect, useCallback } from "react";
import { mutate } from "swr";

/**
 * Hook for handling brand import from URL with streaming progress
 */
export function useImportBrand() {
  const [isImporting, setIsImporting] = useState(false);
  const [importError, setImportError] = useState(null);
  const [progress, setProgress] = useState([]);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const startTimeRef = useRef(null);
  const intervalRef = useRef(null);
  const abortControllerRef = useRef(null);

  // Cleanup interval + abort on unmount
  useEffect(() => {
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
      if (abortControllerRef.current) abortControllerRef.current.abort();
    };
  }, []);

  const cancelImport = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
  }, []);

  const handleImport = async (url) => {
    setIsImporting(true);
    setImportError(null);
    setProgress([]);
    setElapsedSeconds(0);

    // Fresh abort controller per import. Stored in ref so cancelImport
    // can reach it without re-rendering, and so unmount can still abort.
    abortControllerRef.current = new AbortController();
    const { signal } = abortControllerRef.current;

    // Start live timer
    startTimeRef.current = Date.now();
    intervalRef.current = setInterval(() => {
      setElapsedSeconds(Math.floor((Date.now() - startTimeRef.current) / 1000));
    }, 1000);

    try {
      const response = await fetch("/api/brand-kit/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
        signal,
      });

      // Non-streaming errors (auth, validation) return JSON
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || `Import failed (${response.status})`);
      }

      // Read streaming progress events (newline-delimited JSON)
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let resultData = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop(); // keep incomplete line in buffer

        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const event = JSON.parse(line);

            if (event.type === "progress") {
              setProgress((prev) => {
                // Update existing step or add new one
                const idx = prev.findIndex((p) => p.step === event.step);
                if (idx >= 0) {
                  const updated = [...prev];
                  updated[idx] = event;
                  return updated;
                }
                return [...prev, event];
              });
            } else if (event.type === "result") {
              resultData = event;
            } else if (event.type === "error") {
              throw new Error(event.error);
            }
          } catch (parseErr) {
            if (parseErr.message && !parseErr.message.includes("JSON")) {
              throw parseErr; // re-throw non-parse errors (e.g. from "error" event)
            }
          }
        }
      }

      // Server already persisted analysis fields (business_profiles + branding)
      // during the import stream — just revalidate to pull the canonical shape.
      // Optimistic client-side writes here would race with the GET refetch and
      // wipe fields the POST shape doesn't echo back.
      mutate("assets");
      mutate("brand-kit");

      console.log(`[Brand Import Success]
        - Pages analyzed: ${resultData?.pagesAnalyzed || 1}
        - Logo: ${resultData?.logo ? "yes" : "no"}
        - Product images: ${resultData?.productImages?.length || 0}
        - Photography style: ${resultData?.photography_style || "none"}
      `);

      return resultData;
    } catch (error) {
      // User-initiated cancel — not an error, don't surface a banner.
      if (error.name === "AbortError" || signal.aborted) {
        console.log("Import cancelled by user");
        return null;
      }
      console.error("Import failed:", error);
      setImportError(error.message || "Failed to analyze website. Please check the URL and try again.");
    } finally {
      if (intervalRef.current) clearInterval(intervalRef.current);
      abortControllerRef.current = null;
      setIsImporting(false);
    }
  };

  return { handleImport, cancelImport, isImporting, importError, progress, elapsedSeconds, clearError: () => setImportError(null) };
}
