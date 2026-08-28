/**
 * GET /api/landing-page/audits/:id/page?viewport=mobile|desktop — the audited page as one image.
 *
 * ⚠️ NEVER TAKES A URL FROM THE CLIENT. It resolves the picture off the STORED audit row, which is
 * what keeps this from being an open image proxy anyone could point anywhere. The id and a viewport
 * name are the only inputs, and RLS plus the explicit user_id match decide whether the caller owns it.
 *
 * ⚠️ ONE IMAGE, NOT THE MODEL'S TILES. See renderFullPage — the tile cap is a token budget and
 * would cut a real page off two thirds of the way down.
 *
 * ⚠️ THE STORED SHOT FIRST, THE CAPTURE HOST ONLY AS A FALLBACK. Firecrawl expires its screenshot
 * links within days, so re-fetching one was a viewer that quietly stopped working on every audit
 * older than about a week. Rows written before the bucket existed still take the old path, which is
 * why it is kept — but it can only ever serve mobile, because that is the only URL those rows have.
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

  // ⚠️ ONLY MOBILE CAN FALL BACK. `screenshot_url` is the phone capture — see landingPage.js, where
  // the flat field is deliberately the money viewport. Serving it for a desktop request would hand
  // back a phone render labelled desktop, which is worse than handing back nothing.
  if (viewport !== DEFAULT_VIEWPORT || !data.screenshot_url) {
    return NextResponse.json({ error: "No screenshot for this analysis." }, { status: 404 });
  }

  const page = await renderFullPage(data.screenshot_url, DEFAULT_VIEWPORT);
  // ⚠️ 410, NOT 500. The capture host expires its URLs, so this is the EXPECTED end state of an old
  // audit rather than a failure — the client shows the findings without the viewer instead of an
  // error, because the analysis is still perfectly good without the picture.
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
