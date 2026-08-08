import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

/**
 * GET /api/assets/saved?source_url=...
 *
 * Is this external image already in the user's library? Answers the ad preview
 * modal's "Already in Library" state before the user clicks anything.
 *
 * Deliberately not GET /api/assets: that route fetches every row and batch-signs
 * a URL for each one, which is far too much work for a single boolean.
 */
export async function GET(request) {
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError) return NextResponse.json({ error: authError }, { status: 401 });

  const sourceUrl = new URL(request.url).searchParams.get("source_url");
  if (!sourceUrl) {
    return NextResponse.json({ error: "source_url is required" }, { status: 400 });
  }

  const { data, error } = await supabase
    .from("assets")
    .select("id")
    .eq("user_id", user.id)
    .eq("source_url", sourceUrl)
    .limit(1)
    .maybeSingle();

  if (error) {
    console.error("[assets/saved] lookup failed:", error.message);
    return NextResponse.json({ error: "Lookup failed" }, { status: 500 });
  }

  return NextResponse.json({ saved: Boolean(data), assetId: data?.id || null });
}
