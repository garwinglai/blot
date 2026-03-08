import { useState, useRef, useEffect } from "react";
import { mutate } from "swr";

/**
 * Hook for handling brand import from URL with streaming progress
 */
export function useImportBrand(brandKit) {
  const [isImporting, setIsImporting] = useState(false);
  const [importError, setImportError] = useState(null);
  const [progress, setProgress] = useState([]);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [lastImportDuration, setLastImportDuration] = useState(null);
  const startTimeRef = useRef(null);
  const intervalRef = useRef(null);

  // Cleanup interval on unmount
  useEffect(() => {
    return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
  }, []);

  const handleImport = async (url) => {
    setIsImporting(true);
    setImportError(null);
    setProgress([]);
    setElapsedSeconds(0);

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

      // Apply the result
      if (resultData?.analysis) {
        applyImportedData(resultData.analysis, brandKit, url);
      }

      mutate("assets");
      mutate("brand-kit");

      console.log(`[Brand Import Success]
        - Pages analyzed: ${resultData?.pagesAnalyzed || 1}
        - Logo: ${resultData?.logo ? "yes" : "no"}
        - Product images: ${resultData?.productImages?.length || 0}
        - Photography style: ${resultData?.photography_style || "none"}
        - Business type: ${resultData?.business_type || "unknown"}
      `);

      return resultData;
    } catch (error) {
      console.error("Import failed:", error);
      setImportError(error.message || "Failed to analyze website. Please check the URL and try again.");
    } finally {
      if (intervalRef.current) clearInterval(intervalRef.current);
      setLastImportDuration(Math.floor((Date.now() - startTimeRef.current) / 1000));
      setIsImporting(false);
    }
  };

  return { handleImport, isImporting, importError, progress, elapsedSeconds, lastImportDuration, clearError: () => setImportError(null) };
}

function applyImportedData(data, brandKit, scrapedUrl) {
  // Business context
  if (data.business_name || data.industry || data.business_description || scrapedUrl) {
    brandKit.updateBusiness({
      ...brandKit.business,
      business_name: data.business_name || brandKit.business?.business_name,
      industry: data.industry || brandKit.business?.industry,
      business_description: data.business_description || brandKit.business?.business_description,
      target_audience: data.target_audience || brandKit.business?.target_audience,
      ...(scrapedUrl && { source_url: scrapedUrl, last_scraped_at: new Date().toISOString() }),
    });
  }

  // Colors
  if (Array.isArray(data.colors) && data.colors.length) {
    brandKit.updateColors({
      primary: data.colors[0] ? [{ hex: data.colors[0] }] : [null],
      secondary: data.colors[1] ? [{ hex: data.colors[1] }] : [null],
    });
  }

  // Typography hints
  if (data.typography_hints?.length) {
    brandKit.updateTypography({ mode: "styles", values: data.typography_hints });
  }

  // Tagline
  if (data.tagline) {
    brandKit.updateTagline(data.tagline);
  }

  // Value propositions
  if (data.value_props?.length) {
    brandKit.updateValueProps(data.value_props);
  }

  // Words to avoid
  if (data.words_to_avoid?.length) {
    brandKit.updateWordsToAvoid(data.words_to_avoid);
  }

  // Voice
  if (data.voice && Object.keys(data.voice).length) {
    const voiceValues = Object.values(data.voice);
    brandKit.updateVoice(voiceValues);
  }
}
