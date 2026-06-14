import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

// Canvas autosave: read/write the editing session for one source image. This is
// in-progress state only — it never creates or modifies assets.

export async function GET(request) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const key = request.nextUrl.searchParams.get("key");
    if (!key) return NextResponse.json({ session: null });

    const { data, error } = await supabase
      .from("canvas_sessions")
      .select("source_key, source_image_url, doc, gallery, updated_at")
      .eq("user_id", user.id)
      .eq("source_key", key)
      .maybeSingle();

    if (error) {
      console.error("[canvas/session:get]", error);
      return NextResponse.json({ error: "Failed to load session" }, { status: 500 });
    }
    return NextResponse.json({ session: data || null });
  } catch (err) {
    console.error("[canvas/session:get]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { sourceKey, sourceImageUrl, doc, gallery } = await request.json();
    if (!sourceKey || !doc) {
      return NextResponse.json({ error: "sourceKey and doc required" }, { status: 400 });
    }

    const { data, error } = await supabase
      .from("canvas_sessions")
      .upsert(
        {
          user_id: user.id,
          source_key: sourceKey,
          source_image_url: sourceImageUrl || null,
          doc,
          gallery: gallery || [],
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id,source_key" }
      )
      .select("source_key, source_image_url, doc, gallery, updated_at")
      .single();

    if (error) {
      console.error("[canvas/session:post]", error);
      return NextResponse.json({ error: "Failed to save session" }, { status: 500 });
    }
    return NextResponse.json({ session: data });
  } catch (err) {
    console.error("[canvas/session:post]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
