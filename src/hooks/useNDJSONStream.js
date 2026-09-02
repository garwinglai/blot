"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { mutate } from "swr";

/**
 * Generic NDJSON stream consumer.
 * POST to `url` with `body`, read streamed progress/result/error events.
 *
 * Returns { status, progress, error, result, start }
 *   status:   "idle" | "streaming" | "done" | "error"
 *   progress: Array<{ step, status, done? }>
 *   start(body, mutateKeys?): kick off the stream
 */
export default function useNDJSONStream(url) {
  const [status, setStatus] = useState("idle");
  const [progress, setProgress] = useState([]);
  const [error, setError] = useState(null);
  // The status and body of a pre-stream failure, for callers that must tell a
  // 402 from a 500. Null for in-stream errors, which have no status by then.
  const [errorResponse, setErrorResponse] = useState(null);
  const [result, setResult] = useState(null);
  const [events, setEvents] = useState({});
  const abortRef = useRef(null);

  useEffect(() => {
    return () => { abortRef.current?.abort(); };
  }, []);

  const start = useCallback(async (body = {}, mutateKeys = []) => {
    abortRef.current?.abort();

    setStatus("streaming");
    setProgress([]);
    setError(null);
    setErrorResponse(null);
    setResult(null);
    setEvents({});

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        const err = new Error(errorData.message || errorData.error || `Request failed (${response.status})`);
        // ⚠️ THE STATUS AND BODY RIDE ALONG, because flattening them to a string
        // loses the only thing a 402 is for: the out-of-credits modal reads the
        // plan and the held-back balance out of that payload and cannot ask for
        // them again. Additive — every existing consumer reads `error` and is
        // unaffected.
        err.status = response.status;
        err.body = errorData;
        throw err;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let resultData = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop();

        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const event = JSON.parse(line);
            if (event.type === "progress") {
              setProgress((prev) => {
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
            } else {
              // Custom events — store by type for consumers
              setEvents((prev) => ({ ...prev, [event.type]: event }));
            }
          } catch (parseErr) {
            if (parseErr.message && !parseErr.message.includes("JSON")) throw parseErr;
          }
        }
      }

      setResult(resultData);
      setStatus("done");
      for (const key of mutateKeys) mutate(key);
    } catch (err) {
      if (err.name === "AbortError") return;
      setError(err.message);
      if (err.status) setErrorResponse({ status: err.status, body: err.body });
      setStatus("error");
    }
  }, [url]);

  return { status, progress, error, errorResponse, result, events, start };
}
