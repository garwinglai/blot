/**
 * DELETE /api/research/saved/[id] — unsave a competitor ad (by row id).
 *
 * The :id is the saved_competitor_ads row UUID, not meta_ad_id. RLS already
 * scopes deletes to the requesting user; the .eq("user_id") on the query is
 * defense in depth.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { removeStoredThumbnail } from "@/lib/research/thumbnailStore";
import { deleteReferenceAsset } from "@/lib/research/referenceAsset";

export async function DELETE(_request, { params }) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    if (!id) {
      return NextResponse.json({ error: "Ad id required" }, { status: 400 });
    }

    // Grab the stored-thumbnail path before deleting so we can GC the object.
    const { data: row } = await supabase
      .from("saved_competitor_ads")
      .select("ad_data")
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle();

    const { error } = await supabase
      .from("saved_competitor_ads")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);

    if (error) {
      console.error("[research/saved DELETE] DB error:", error);
      return NextResponse.json({ error: "Failed to unsave ad" }, { status: 500 });
    }

    // Order matters: drop the mirrored assets row BEFORE the object, so a
    // failure here never leaves a library row pointing at bytes that are gone.
    await deleteReferenceAsset(supabase, user.id, row?.ad_data?.thumb_path);
    await removeStoredThumbnail(supabase, row?.ad_data?.thumb_path);

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[research/saved DELETE] error:", err);
    return NextResponse.json({ error: err?.message || "Failed to unsave ad" }, { status: 500 });
  }
}
