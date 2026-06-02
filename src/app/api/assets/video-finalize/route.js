import { getAuthUser } from "@/lib/utils/withAuth";
import { NextResponse } from "next/server";

const ALLOWED_VIDEO_TYPES = ["video/mp4", "video/quicktime", "video/webm"];

// Called after the browser has uploaded the video directly to the "videos"
// bucket via a signed upload URL. Records the asset row and returns a signed
// read URL so the library can render it immediately.
export async function POST(request) {
  try {
    const { user, error, supabase } = await getAuthUser();
    if (error) return NextResponse.json({ error }, { status: 401 });

    const { storage_path, file_name, file_size, mime_type, asset_category } =
      await request.json();

    if (!storage_path || !file_name || !mime_type) {
      return NextResponse.json(
        { error: "Missing required fields" },
        { status: 400 }
      );
    }
    if (!ALLOWED_VIDEO_TYPES.includes(mime_type)) {
      return NextResponse.json({ error: "Invalid video type" }, { status: 400 });
    }
    // Guard against a path outside the caller's own folder.
    if (!storage_path.startsWith(`${user.id}/`)) {
      return NextResponse.json({ error: "Invalid storage path" }, { status: 400 });
    }

    const { data: signedUrlData, error: urlError } = await supabase.storage
      .from("videos")
      .createSignedUrl(storage_path, 31536000); // 1 year

    if (urlError) {
      console.error("Signed URL generation error:", urlError);
      // The object is already uploaded; clean it up so we don't orphan it.
      await supabase.storage.from("videos").remove([storage_path]);
      return NextResponse.json(
        { error: "Failed to generate video URL" },
        { status: 500 }
      );
    }

    const { data: asset, error: dbError } = await supabase
      .from("assets")
      .insert({
        user_id: user.id,
        file_name,
        file_type: "video",
        file_size: file_size || 0,
        storage_path,
        mime_type,
        source_url: signedUrlData.signedUrl,
        ...(asset_category && { asset_category }),
      })
      .select()
      .single();

    if (dbError) {
      console.error("Database insert error:", dbError);
      await supabase.storage.from("videos").remove([storage_path]);
      return NextResponse.json(
        { error: "Failed to save video metadata" },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      asset: { ...asset, url: signedUrlData.signedUrl },
    });
  } catch (error) {
    console.error("Video finalize error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
