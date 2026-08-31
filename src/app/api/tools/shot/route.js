/**
 * GET /api/tools/shot?token=…&viewport=mobile|desktop&section=3
 *   — the one screen of the page a finding is about.
 *
 * ⚠️ EVIDENCE BELONGS WITH THE CLAIM. "Your price is not visible before anyone
 * scrolls" is an assertion, and an assertion the owner cannot check is worth less
 * than no assertion at all. This is the same call the product's audit panel made:
 * not a full page pinned beside the list — that spends most of its space on parts
 * of the page no finding is about and leaves the reader matching cards to places
 * themselves — but the actual screen, under the finding that is about it.
 *
 * ⚠️ NEVER TAKES A PATH FROM THE CLIENT. It takes the run's token and resolves
 * the stored path off the row. A route that accepted a bucket path would be an
 * arbitrary-object reader for a private bucket, and the token is the only thing
 * that says this caller is entitled to this run's pictures.
 *
 * ⚠️ ABSENCE IS NORMAL AND MUST NEVER READ AS AN ERROR. A whole-page finding has
 * no section, a failed render leaves no shot, and a model can name a section past
 * the end of a truncated capture. All three answer 404 and the report simply
 * renders that finding without a picture.
 */

import { NextResponse } from "next/server";
import { createAdminClient } from "@/services/database/admin";
import { cropSection, normalizeViewport } from "@/services/analysis/onDemand/imageBytes";
import { readPageShot, FREE_TOOL_SHOTS_BUCKET } from "@/services/analysis/onDemand/pageShots";
import { looksLikeVerifyToken } from "@/lib/tools/verifyToken";
import { getRunByToken } from "@/lib/tools/freeToolStore";

export const maxDuration = 30;

/** Above any page the tiler will ever produce. A bound on the input, not on real pages. */
const MAX_SECTION = 64;

const missing = () => NextResponse.json({ error: "No screenshot for that part of the page." }, { status: 404 });

export async function GET(request) {
  const q = new URL(request.url).searchParams;
  const token = q.get("token");

  // Cheap rejection before touching the database, so a crawler walking this
  // endpoint with junk costs a regex rather than a query.
  if (!looksLikeVerifyToken(token)) return missing();

  const section = Number(q.get("section"));
  if (!Number.isInteger(section) || section < 1 || section > MAX_SECTION) return missing();
  const viewport = normalizeViewport(q.get("viewport"));

  const run = await getRunByToken(token);
  const shotPaths = run?.result?.shot_paths;
  if (!shotPaths) return missing();

  const stored = await readPageShot(shotPaths, viewport, {
    supabase: createAdminClient(),
    bucket: FREE_TOOL_SHOTS_BUCKET,
  });
  if (!stored) return missing();

  const crop = await cropSection(stored.bytes, {
    section,
    sectionHeight: stored.sectionHeight,
    height: stored.height,
  });
  if (!crop) return missing();

  return new NextResponse(Buffer.from(crop.image), {
    headers: {
      "Content-Type": "image/jpeg",
      // ⚠️ PRIVATE, NOT public. The URL carries a live credential and the picture
      // is of somebody's business, so a shared cache holding it would serve one
      // stranger's page to another. Immutable because a stored shot never changes:
      // the browser re-uses it while the reader scrolls, without asking again.
      "Cache-Control": "private, max-age=3600, immutable",
    },
  });
}
