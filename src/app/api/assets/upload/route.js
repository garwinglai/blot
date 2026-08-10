import { getAuthUser } from "@/lib/utils/withAuth";
import { sanitizeFilename, getUniqueFilename } from "@/lib/utils/filename";
import { uploadThumbnail } from "@/services/assets/thumbnails";
import { NextResponse } from "next/server";

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB

const ALLOWED_TYPES = {
  image: [
    "image/jpeg",
    "image/png",
    "image/gif",
    "image/webp",
    "image/svg+xml",
  ],
  document: ["application/pdf"],
};

function getFileType(mimeType) {
  for (const [type, mimes] of Object.entries(ALLOWED_TYPES)) {
    if (mimes.includes(mimeType)) {
      return type;
    }
  }
  return null;
}

export async function POST(request) {
  try {
    const { user, error, supabase } = await getAuthUser();
    if (error) return NextResponse.json({ error }, { status: 401 });

    // Parse form data
    const formData = await request.formData();
    const file = formData.get("file");
    const category = formData.get("category");

    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    // Validate file size
    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: "File size exceeds 10MB limit" },
        { status: 400 }
      );
    }

    // Validate file type
    const fileType = getFileType(file.type);
    if (!fileType) {
      return NextResponse.json(
        {
          error: "Invalid file type. Allowed: JPG, PNG, GIF, WebP, SVG, PDF",
        },
        { status: 400 }
      );
    }

    // Sanitize filename and check for duplicates
    const sanitizedName = sanitizeFilename(file.name);
    const { filename: uniqueName, wasRenamed } = await getUniqueFilename(
      supabase,
      user.id,
      sanitizedName
    );
    const timestamp = Date.now();
    const storagePath = `${user.id}/${timestamp}_${uniqueName}`;

    // Convert file to buffer
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    // Upload to Supabase storage
    const { error: uploadError } = await supabase.storage
      .from("assets")
      .upload(storagePath, buffer, {
        contentType: file.type,
        upsert: false,
      });

    if (uploadError) {
      console.error("Storage upload error:", uploadError);
      return NextResponse.json(
        { error: "Failed to upload file to storage" },
        { status: 500 }
      );
    }

    // Pre-generate a small thumbnail for fast grid rendering (best-effort —
    // images only; PDFs/SVGs fall back to the full file in the UI).
    if (fileType === "image") {
      await uploadThumbnail({
        supabase,
        storagePath,
        sourceBuffer: buffer,
        mimeType: file.type,
      });
    }

    // Generate signed URL
    const { data: signedUrlData, error: urlError } = await supabase.storage
      .from("assets")
      .createSignedUrl(storagePath, 31536000); // 1 year

    if (urlError) {
      console.error("Signed URL generation error:", urlError);
      // Cleanup uploaded file
      await supabase.storage.from("assets").remove([storagePath]);
      return NextResponse.json(
        { error: "Failed to generate file URL" },
        { status: 500 }
      );
    }

    // A brand has one logo. Demote any previous logo before flagging the new one
    // so `is_logo` never matches two rows (same rule as the brand-kit import
    // route). The old file stays in the assets library, just unflagged.
    if (category === "logo") {
      await supabase
        .from("assets")
        .update({ is_logo: false })
        .eq("user_id", user.id)
        .eq("is_logo", true);
    }

    // Save metadata to database (include signed URL so future reads skip signing)
    const { data: asset, error: dbError } = await supabase
      .from("assets")
      .insert({
        user_id: user.id,
        file_name: uniqueName,
        file_type: fileType,
        file_size: file.size,
        storage_path: storagePath,
        mime_type: file.type,
        source_url: signedUrlData.signedUrl,
        ...(category && { asset_category: category, is_logo: category === "logo" }),
      })
      .select()
      .single();

    if (dbError) {
      console.error("Database insert error:", dbError);
      // Cleanup uploaded file
      await supabase.storage.from("assets").remove([storagePath]);
      return NextResponse.json(
        { error: "Failed to save asset metadata" },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      asset: {
        ...asset,
        url: signedUrlData.signedUrl,
      },
      wasRenamed,
      originalName: wasRenamed ? sanitizedName : undefined,
    });
  } catch (error) {
    console.error("Upload error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
