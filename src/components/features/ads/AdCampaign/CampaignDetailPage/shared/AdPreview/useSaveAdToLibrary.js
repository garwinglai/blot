"use client";

import { useState, useCallback } from "react";
import useSWR, { mutate } from "swr";
import { canonicalSourceUrl } from "./adImageUrl";

const fetchSavedState = async (url) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error("Lookup failed");
  return res.json();
};

/**
 * Save a live ad's image into the asset library, and know on open whether it's
 * already there.
 *
 * Posts to /api/assets/save-selected, which downloads the bytes server-side and
 * stores them in Supabase — so the copy outlives the expiring Meta CDN link.
 * That route dedups on source_url, which is why we send the canonical path
 * rather than the signed URL, and why the same key answers the lookup.
 *
 * Status: checking | idle | saving | saved | exists | error
 */
export function useSaveAdToLibrary({ imageUrl, fileName }) {
  const [status, setStatus] = useState("idle");
  const [error, setError] = useState(null);

  const sourceUrl = canonicalSourceUrl(imageUrl);

  // Answers "is it already in the library" before the user clicks. A failed
  // lookup is not worth surfacing — the button just falls back to offering the
  // save, and the server dedups if it turns out to be a repeat.
  const { data: lookup, isLoading } = useSWR(
    sourceUrl ? `/api/assets/saved?source_url=${encodeURIComponent(sourceUrl)}` : null,
    fetchSavedState,
    { revalidateOnFocus: false, shouldRetryOnError: false }
  );

  const save = useCallback(async () => {
    if (!imageUrl || status === "saving") return;
    setStatus("saving");
    setError(null);

    try {
      const res = await fetch("/api/assets/save-selected", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          images: [{
            imageUrl,
            fileName: fileName || "Ad creative",
            category: "general",
            sourceUrl,
          }],
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || `Save failed (${res.status})`);

      if (data.saved > 0) {
        // Refresh the library's SWR cache so the asset is there when the user
        // navigates over, without a hard reload.
        mutate("assets");
        setStatus("saved");
      } else if (data.failed > 0) {
        // Report what actually went wrong instead of guessing at a cause.
        throw new Error(data.errors?.[0] || "Couldn't save this image.");
      } else if (data.message) {
        // The route's dedup path — it only sets a message when it skipped
        // images it already had. Zero saved with no message means the URL never
        // passed validation, which is a failure, not a no-op.
        setStatus("exists");
      } else {
        throw new Error("This image can't be saved.");
      }
    } catch (err) {
      setError(err.message);
      setStatus("error");
    }
  }, [imageUrl, fileName, sourceUrl, status]);

  // The lookup only speaks for the untouched state. Once the user has acted,
  // the local status wins, so a fresh revalidation can't undo what they just did.
  let effectiveStatus = status;
  if (status === "idle") {
    if (isLoading) effectiveStatus = "checking";
    else if (lookup?.saved) effectiveStatus = "exists";
  }

  return { status: effectiveStatus, error, save };
}
