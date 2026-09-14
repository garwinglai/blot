/**
 * GET /api/tools/creative?token=… — the ad the critique is about.
 *
 * ⚠️ A critique without the creative is unreadable. "The headline disappears
 * against the background" and "the product is not clear until the second beat"
 * are claims about something the reader has to be able to look at. Same call the
 * landing page findings make with their screenshots: evidence sits with the
 * claim, or the claim is just an assertion.
 *
 * ⚠️ Never takes a path from the client. It takes the run's token and resolves
 * the stored path off the row. A route that accepted a bucket path would be an
 * arbitrary-object reader for a private bucket holding other people's uploads.
 *
 * ⚠️ It serves only what the run itself declared. The content type comes from the
 * row's own `input.mime_type` — which for an image was set by sniffing the actual
 * bytes, not by trusting the browser — and anything outside the allowed list is
 * refused rather than echoed back. Serving an attacker-chosen content type off
 * our own origin is how an upload endpoint becomes a stored XSS.
 */

import { NextResponse } from "next/server";
import { createAdminClient } from "@/services/database/admin";
import { looksLikeVerifyToken } from "@/lib/tools/verifyToken";
import { getRunByToken } from "@/lib/tools/freeToolStore";

export const maxDuration = 30;

/** Exactly what the upload path accepts, and nothing that could execute. */
const SERVABLE = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "video/mp4",
  "video/quicktime",
  "video/webm",
]);

const missing = () => NextResponse.json({ error: "No creative for this report." }, { status: 404 });

export async function GET(request) {
  const token = new URL(request.url).searchParams.get("token");
  if (!looksLikeVerifyToken(token)) return missing();

  const run = await getRunByToken(token);
  // Only the ad tool keeps its upload; anything else either never had one or has
  // had it swept, and both are a plain 404 rather than an error.
  if (!run || run.tool !== "ad" || !run.upload_path) return missing();

  const mime = String(run.input?.mime_type || "").toLowerCase();
  if (!SERVABLE.has(mime)) return missing();

  const { data, error } = await createAdminClient()
    .storage.from("free-tool-uploads")
    .download(run.upload_path);

  if (error || !data) {
    // A blob can be gone while its row survives — a swept upload, a failed
    // prune. Not worth shouting about, and the report renders without it.
    console.warn("[tools/creative] download failed:", error?.message || "no data");
    return missing();
  }

  return new NextResponse(Buffer.from(await data.arrayBuffer()), {
    headers: {
      "Content-Type": mime,
      // ⚠️ Private, not public. The URL carries a live credential and the file is
      // somebody's unreleased ad, so a shared cache holding it would serve one
      // stranger's creative to another.
      "Cache-Control": "private, max-age=3600, immutable",
      // Belt and braces on top of the allowlist above: never let a browser
      // reinterpret these bytes as something executable.
      "X-Content-Type-Options": "nosniff",
    },
  });
}
