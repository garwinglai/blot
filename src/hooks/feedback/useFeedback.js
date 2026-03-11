"use client";

import { useState, useCallback } from "react";
import { getConsoleLogs } from "@/lib/utils/consoleCapture";

export function useFeedback() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const submitFeedback = useCallback(async ({ type, message, stepsToReproduce }) => {
    setLoading(true);
    setError(null);

    try {
      const response = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type,
          message,
          stepsToReproduce: stepsToReproduce || null,
          pageUrl: window.location.pathname + window.location.search,
          userAgent: navigator.userAgent,
          viewport: `${window.innerWidth}x${window.innerHeight}`,
          consoleLogs: getConsoleLogs(),
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to submit feedback");
      }

      setLoading(false);
      return { success: true, feedback: data.feedback };
    } catch (err) {
      setError(err.message);
      setLoading(false);
      return { success: false, error: err.message };
    }
  }, []);

  return { submitFeedback, loading, error };
}
