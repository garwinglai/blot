/**
 * GET /api/landing-page/audits/:id/shot?viewport=mobile|desktop&section=3
 *   — the one screen of the page a finding is about.
 *
 * ⚠️ Never takes a URL from the client, same as the /page route. The id resolves a stored path off
 * the row, and RLS plus the explicit user_id match decide whether the caller owns it.
 *
 * Absence is normal here and must never read as an error: a whole-page finding has no section, an
 * old audit has no stored shot, and a finding can point past a truncated capture. All three render
 * the card without a picture.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { cropSection, normalizeViewport } from "@/services/analysis/onDemand/imageBytes";
import { readPageShot } from "@/services/analysis/onDemand/pageShots";

export const maxDuration = 30;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Above any page the tiler will ever produce. A bound on the input, not on real pages. */
const MAX_SECTION = 64;

export async function GET(request, { params }) {
  const { id } = await params;
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!UUID_RE.test(id || "")) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const q = new URL(request.url).searchParams;
  const viewport = normalizeViewport(q.get("viewport"));
  const section = Number(q.get("section"));
  if (!Number.isInteger(section) || section < 1 || section > MAX_SECTION) {
    return NextResponse.json({ error: "No screenshot for that part of the page." }, { status: 404 });
  }

  const { data } = await supabase
    .from("landing_page_audits")
    .select("shot_paths")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  const stored = await readPageShot(data?.shot_paths, viewport, { supabase });
  if (!stored) return NextResponse.json({ error: "No screenshot for this analysis." }, { status: 404 });

  const crop = await cropSection(stored.bytes, {
    section,
    sectionHeight: stored.sectionHeight,
    height: stored.height,
  });
  if (!crop) return NextResponse.json({ error: "No screenshot for that part of the page." }, { status: 404 });

  return new NextResponse(Buffer.from(crop.image), {
    headers: {
      "Content-Type": "image/jpeg",
      // Immutable: a crop of a snapshot. Private, because it is a picture of one user's page.
      "Cache-Control": "private, max-age=86400, immutable",
      "X-Crop-Width": String(crop.width),
      "X-Crop-Height": String(crop.height),
      // Where this screen starts down the page, so the viewer can offer "see it in context".
      "X-Crop-Top": String(crop.top),
    },
  });
}
