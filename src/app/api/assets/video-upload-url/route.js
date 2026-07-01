import { getAuthUser } from "@/lib/utils/withAuth";
import { sanitizeFilename, getUniqueFilename } from "@/lib/utils/filename";
import { NextResponse } from "next/server";

// Videos bypass the API body limit by uploading straight to Supabase storage.
// This route only mints a short-lived signed upload URL; the bytes never pass
// through Vercel. The "videos" bucket enforces size + mime at the storage layer.
const MAX_VIDEO_SIZE = 100 * 1024 * 1024; // 100MB

const ALLOWED_VIDEO_TYPES = ["video/mp4", "video/quicktime", "video/webm"];

export async function POST(request) {
  try {
    const { user, error, supabase } = await getAuthUser();
    if (error) return NextResponse.json({ error }, { status: 401 });

    const { fileName, fileType, fileSize } = await request.json();

    if (!fileName) {
      return NextResponse.json({ error: "Missing file name" }, { status: 400 });
    }
    if (!ALLOWED_VIDEO_TYPES.includes(fileType)) {
      return NextResponse.json(
        { error: "Invalid video type. Allowed: MP4, MOV, WebM" },
        { status: 400 }
      );
    }
    if (typeof fileSize === "number" && fileSize > MAX_VIDEO_SIZE) {
      return NextResponse.json(
        { error: "Video exceeds 100MB limit" },
        { status: 400 }
      );
    }

    const sanitizedName = sanitizeFilename(fileName);
    const { filename: uniqueName, wasRenamed } = await getUniqueFilename(
      supabase,
      user.id,
      sanitizedName
    );
    const timestamp = Date.now();
    const storagePath = `${user.id}/${timestamp}_${uniqueName}`;

    const { data, error: signError } = await supabase.storage
      .from("videos")
      .createSignedUploadUrl(storagePath);

    if (signError || !data) {
      console.error("Signed upload URL error:", signError);
      return NextResponse.json(
        { error: "Failed to prepare upload" },
        { status: 500 }
      );
    }

    return NextResponse.json({
      path: storagePath,
      token: data.token,
      fileName: uniqueName,
      wasRenamed,
      originalName: wasRenamed ? sanitizedName : undefined,
    });
  } catch (error) {
    console.error("Video upload URL error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
