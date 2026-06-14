"use client";

import { useCallback } from "react";
import useSWR from "swr";

const fetchSession = async (key) => {
  if (!key) return null;
  const res = await fetch(`/api/canvas/session?key=${encodeURIComponent(key)}`);
  if (!res.ok) return null;
  const data = await res.json();
  return data.session || null;
};

/**
 * Autosave for the Canvas studio, scoped to one source image (`sourceKey`).
 * `session` is the saved editing state (or null) once loaded; `saveSession`
 * upserts the current doc + gallery. Persists editing state only — never assets.
 */
export function useCanvasSession(sourceKey) {
  const { data: session, error, isLoading, mutate } = useSWR(
    sourceKey ? ["canvas-session", sourceKey] : null,
    () => fetchSession(sourceKey),
    { revalidateOnFocus: false, revalidateOnReconnect: false, dedupingInterval: 60000 }
  );

  const saveSession = useCallback(async ({ sourceImageUrl, doc, gallery }) => {
    if (!sourceKey || !doc) return null;
    try {
      const res = await fetch("/api/canvas/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sourceKey, sourceImageUrl, doc, gallery }),
      });
      const data = await res.json();
      if (res.ok && data.session) {
        mutate(data.session, false);
        return data.session;
      }
    } catch {
      // Autosave is best-effort — a failed write shouldn't disrupt editing.
    }
    return null;
  }, [sourceKey, mutate]);

  return { session, isLoading, error, saveSession };
}
