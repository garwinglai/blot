/**
 * GET /api/landing-page/audits/:id/page?viewport=mobile|desktop — the audited page as one image.
 *
 * ⚠️ Never takes a URL from the client. It resolves the picture off the stored audit row, which
 * keeps this from being an open image proxy. The id and a viewport name are the only inputs, and
 * RLS plus the explicit user_id match decide whether the caller owns it.
 *
 * One image, not the model's tiles. See renderFullPage. The tile cap is a token budget and would
 * cut a real page off partway down.
 *
 * The stored shot comes first. Firecrawl expires its screenshot links within days, so the capture
 * host is only a fallback for rows with no stored shot, and it can only serve mobile.
 *
 * The metadata the client needs to turn a finding's section number into a scroll position rides in
 * headers rather than a second round trip: the image IS the response body.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { renderFullPage, normalizeViewport, DEFAULT_VIEWPORT } from "@/services/analysis/onDemand/imageBytes";
import { readPageShot, storedViewports } from "@/services/analysis/onDemand/pageShots";

export const maxDuration = 60;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request, { params }) {
  const { id } = await params;
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!UUID_RE.test(id || "")) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const viewport = normalizeViewport(new URL(request.url).searchParams.get("viewport"));

  const { data } = await supabase
    .from("landing_page_audits")
    .select("screenshot_url, shot_paths")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!data) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const stored = await readPageShot(data.shot_paths, viewport, { supabase });
  if (stored) {
    return image(stored.bytes, stored, storedViewports(data.shot_paths));
  }

  // ⚠️ Only mobile can fall back. `screenshot_url` is the phone capture (see landingPage.js).
  // Serving it for a desktop request would return a phone render labelled desktop.
  if (viewport !== DEFAULT_VIEWPORT || !data.screenshot_url) {
    return NextResponse.json({ error: "No screenshot for this analysis." }, { status: 404 });
  }

  const page = await renderFullPage(data.screenshot_url, DEFAULT_VIEWPORT);
  // 410, not 500. The capture host expires its URLs, so this is the expected end state of an old
  // audit. The client shows the findings without the viewer instead of an error.
  if (!page) return NextResponse.json({ error: "The screenshot for this analysis has expired." }, { status: 410 });

  return image(Buffer.from(page.image), page, [DEFAULT_VIEWPORT]);
}

function image(bytes, geometry, available) {
  return new NextResponse(bytes, {
    headers: {
      "Content-Type": "image/jpeg",
      // Immutable: an audit is a snapshot and its image never changes. Private, because it is a
      // picture of one user's page and must not sit in a shared cache.
      "Cache-Control": "private, max-age=86400, immutable",
      "X-Page-Width": String(geometry.width),
      "X-Page-Height": String(geometry.height),
      "X-Page-Section-Height": String(geometry.sectionHeight),
      "X-Page-Truncated": geometry.truncated ? "1" : "0",
      // Which devices this audit HAS, so the viewer's toggle offers only the ones that will load
      // rather than a second tab that 404s.
      "X-Page-Viewports": available.join(","),
    },
  });
}
