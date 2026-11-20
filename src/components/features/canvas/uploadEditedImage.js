"use client";

import { createClient } from "@/services/database/client";

/**
 * Upload the flattened canvas picture straight to storage and return its staging
 * path. The save routes take that path, never the bytes: a full-size ad sent in a
 * request body is over Vercel's 4.5 MB limit and comes back 413.
 */
export default async function uploadEditedImage(dataUrl) {
  const blob = await (await fetch(dataUrl)).blob();
  const res = await fetch("/api/assets/image-upload-url", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fileType: blob.type }),
  });
  const d = await res.json().catch(() => ({}));
  if (!res.ok || !d.path) throw new Error(d?.error || `Upload failed (${res.status})`);
  const { error } = await createClient().storage
    .from("assets")
    .uploadToSignedUrl(d.path, d.token, blob, { contentType: blob.type });
  if (error) throw new Error(error.message || "Upload failed");
  return d.path;
}
