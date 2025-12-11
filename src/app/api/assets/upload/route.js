import { getAuthUser } from "@/lib/utils/withAuth";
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

function sanitizeFilename(filename) {
  // Remove extension, sanitize, then add extension back
  const lastDot = filename.lastIndexOf(".");
  const name = lastDot > 0 ? filename.slice(0, lastDot) : filename;
  const ext = lastDot > 0 ? filename.slice(lastDot) : "";

  const sanitized = name
    .replace(/[^a-zA-Z0-9\-]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, ""); // Remove leading/trailing underscores

  return (sanitized || "asset") + ext.toLowerCase();
}

export async function POST(request) {
  try {
    const { user, error, supabase } = await getAuthUser();
    if (error) return NextResponse.json({ error }, { status: 401 });

    // Parse form data
    const formData = await request.formData();
    const file = formData.get("file");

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

    // Sanitize filename
    const sanitizedName = sanitizeFilename(file.name);
    const timestamp = Date.now();
    const storagePath = `${user.id}/${timestamp}_${sanitizedName}`;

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

    // Save metadata to database
    const { data: asset, error: dbError } = await supabase
      .from("assets")
      .insert({
        user_id: user.id,
        file_name: sanitizedName,
        file_type: fileType,
        file_size: file.size,
        storage_path: storagePath,
        mime_type: file.type,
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
    });
  } catch (error) {
    console.error("Upload error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
