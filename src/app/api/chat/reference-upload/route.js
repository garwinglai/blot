/**
 * POST /api/chat/reference-upload  (multipart: file)
 *
 * Stores an image the user dropped into chat purely as GENERATION REFERENCE,
 * without adding it to their asset library. A competitor ad dragged in from the
 * Research panel is grounding for "make me one like this" — it is not the user's
 * creative, so it must never appear in Assets. Saving stays an explicit act
 * (the Research panel's bookmark), never a side effect of dragging.
 *
 * Why store the bytes at all instead of passing the Meta CDN url through: the
 * image models fetch reference urls themselves (services/fal editImage sends
 * `image_urls`), and Meta CDN urls are signed and expire in days. The raw url
 * also can't survive conversation history, which a later "regenerate like that
 * one" reads back. So we write to a `references/` prefix in the assets bucket
 * and hand back a long-lived signed url.
 *
 * The deliberate difference from /api/assets/upload: NO `assets` row. Every
 * surface that lists a user's images (the Assets panel, brand kit, # mention
 * search) reads that table, so skipping the insert keeps the reference out of
 * all of them at once, with nothing to filter.
 */

import { getAuthUser } from "@/lib/utils/withAuth";
import { sanitizeFilename } from "@/lib/utils/filename";
import { NextResponse } from "next/server";

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB (match api/assets/upload)
const SIGNED_URL_TTL = 31536000; // 1 year (match api/assets)
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"];

export async function POST(request) {
  try {
    const { user, error, supabase } = await getAuthUser();
    if (error) return NextResponse.json({ error }, { status: 401 });

    const formData = await request.formData();
    const file = formData.get("file");
    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }
    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json({ error: "File size exceeds 10MB limit" }, { status: 400 });
    }
    if (!ALLOWED_TYPES.includes(file.type)) {
      return NextResponse.json(
        { error: "Invalid file type. Allowed: JPG, PNG, GIF, WebP" },
        { status: 400 },
      );
    }

    // user.id stays the leading segment so the bucket's per-user policies apply
    // exactly as they do for library assets.
    const storagePath = `${user.id}/references/${Date.now()}_${sanitizeFilename(file.name)}`;
    const buffer = Buffer.from(await file.arrayBuffer());

    const { error: uploadError } = await supabase.storage
      .from("assets")
      .upload(storagePath, buffer, { contentType: file.type, upsert: false });

    if (uploadError) {
      console.error("[chat/reference-upload] storage upload failed:", uploadError.message);
      return NextResponse.json({ error: "Failed to store reference image" }, { status: 500 });
    }

    const { data: signed, error: urlError } = await supabase.storage
      .from("assets")
      .createSignedUrl(storagePath, SIGNED_URL_TTL);

    if (urlError || !signed?.signedUrl) {
      await supabase.storage.from("assets").remove([storagePath]);
      console.error("[chat/reference-upload] signing failed:", urlError?.message);
      return NextResponse.json({ error: "Failed to generate reference URL" }, { status: 500 });
    }

    return NextResponse.json({ url: signed.signedUrl });
  } catch (err) {
    console.error("[chat/reference-upload] error:", err?.message);
    return NextResponse.json({ error: "Failed to store reference image" }, { status: 500 });
  }
}
