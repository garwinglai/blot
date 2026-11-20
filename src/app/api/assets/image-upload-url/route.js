import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { stageUploadPath } from "@/services/assets/stagedImage";

/**
 * POST /api/assets/image-upload-url — a one-time link to upload an edited picture
 * straight to storage. The bytes never pass through Vercel, whose 4.5 MB body limit
 * refused every full-size ad (see services/assets/stagedImage). The save route then
 * takes the returned path and checks the file itself.
 *
 * Body: { fileType: "image/png" | "image/jpeg" | "image/webp" }
 * Returns: { path, token }
 */
export async function POST(request) {
  try {
    const { user, error, supabase } = await getAuthUser();
    if (error || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { fileType } = await request.json().catch(() => ({}));
    const path = stageUploadPath(user.id, fileType);
    if (!path) return NextResponse.json({ error: "Image must be PNG, JPEG or WebP" }, { status: 400 });

    const { data, error: signErr } = await supabase.storage.from("assets").createSignedUploadUrl(path);
    if (signErr || !data?.token) {
      console.error("[image-upload-url]", signErr?.message);
      return NextResponse.json({ error: "Failed to prepare upload" }, { status: 500 });
    }
    return NextResponse.json({ path, token: data.token });
  } catch (e) {
    console.error("[image-upload-url]", e);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
