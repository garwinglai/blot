/**
 * Media proxy for competitor-research creative.
 *
 * GET /api/research/image?url=<encoded Meta CDN url>
 *
 * Instagram/Facebook creative is served from *.cdninstagram.com / *.fbcdn.net.
 * Privacy filters and ad blockers routinely block requests to those hosts, so
 * the cards render blank even though the URL is valid. Streaming the bytes back
 * through our own origin sidesteps that — the browser only ever sees our domain.
 *
 * Host is allowlisted (no open proxy / SSRF), and Range is forwarded so video
 * seeking keeps working.
 */

import { NextResponse } from "next/server";
// Shared with /api/chat/reference-upload, which fetches the same class of url.
// Two copies of an allowlist is two allowlists that will disagree.
import { isMetaCdnUrl } from "@/lib/utils/metaCdnHost";

export async function GET(request) {
  const target = request.nextUrl.searchParams.get("url");
  if (!target) {
    return new NextResponse("Missing url", { status: 400 });
  }
  if (!isMetaCdnUrl(target)) {
    return new NextResponse("Host not allowed", { status: 403 });
  }

  const range = request.headers.get("range");
  try {
    const upstream = await fetch(target, {
      headers: {
        // A browsery UA avoids the occasional CDN edge that 403s bare clients.
        "user-agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
        ...(range ? { Range: range } : {}),
      },
    });

    if (!upstream.ok && upstream.status !== 206) {
      return new NextResponse("Upstream error", { status: 502 });
    }

    const contentType =
      upstream.headers.get("content-type") || "application/octet-stream";
    const contentRange = upstream.headers.get("content-range");

    const headers = {
      "Content-Type": contentType,
      // Signed URLs rotate but the bytes don't; a day of caching is plenty.
      "Cache-Control": "public, max-age=86400, immutable",
    };
    if (contentRange) {
      headers["Content-Range"] = contentRange;
      headers["Accept-Ranges"] = "bytes";
    }

    return new NextResponse(upstream.body, {
      status: upstream.status,
      headers,
    });
  } catch {
    return new NextResponse("Fetch failed", { status: 502 });
  }
}
