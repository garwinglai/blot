import { getAuthUser } from "@/lib/utils/withAuth";
import { sanitizeFilename, getUniqueFilename } from "@/lib/utils/filename";
import { deriveThumbPath } from "@/services/assets/thumbnails";
import { NextResponse } from "next/server";

const SIGNED_URL_TTL = 31536000; // 1 year

// Batch-sign a set of paths in one storage call; returns a path → URL map.
async function signBatch(supabase, bucket, paths) {
  const map = new Map();
  const unique = [...new Set(paths.filter(Boolean))];
  if (unique.length === 0) return map;
  const { data } = await supabase.storage
    .from(bucket)
    .createSignedUrls(unique, SIGNED_URL_TTL);
  for (const row of data || []) {
    if (row?.signedUrl) map.set(row.path, row.signedUrl);
  }
  return map;
}

// GET - List all user assets with signed URLs
export async function GET() {
  try {
    const { user, error, supabase } = await getAuthUser();
    if (error) return NextResponse.json({ error }, { status: 401 });

    // Fetch user's assets
    const { data: assets, error: fetchError } = await supabase
      .from("assets")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });

    if (fetchError) {
      console.error("Failed to fetch assets:", fetchError);
      return NextResponse.json(
        { error: "Failed to fetch assets" },
        { status: 500 }
      );
    }

    // Batch-sign full files (grouped by bucket) and image thumbnails in three
    // storage calls instead of one per asset.
    const imageRows = assets.filter((a) => a.file_type === "image");
    const nonVideoRows = assets.filter((a) => a.file_type !== "video");
    const videoRows = assets.filter((a) => a.file_type === "video");

    const [fullAssets, fullVideos, thumbs] = await Promise.all([
      signBatch(supabase, "assets", nonVideoRows.map((a) => a.storage_path)),
      signBatch(supabase, "videos", videoRows.map((a) => a.storage_path)),
      signBatch(supabase, "assets", imageRows.map((a) => deriveThumbPath(a.storage_path))),
    ]);

    const assetsWithUrls = assets.map((asset) => {
      const fullMap = asset.file_type === "video" ? fullVideos : fullAssets;
      const url = fullMap.get(asset.storage_path) || null;
      // Thumb signed URL exists even for older assets without a thumb file —
      // the UI falls back to `url` on the resulting 404 (onError).
      const thumbUrl =
        asset.file_type === "image"
          ? thumbs.get(deriveThumbPath(asset.storage_path)) || url
          : url;
      return { ...asset, url, thumb_url: thumbUrl };
    });

    return NextResponse.json({ assets: assetsWithUrls });
  } catch (error) {
    console.error("Assets GET error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// PATCH - Rename an asset
export async function PATCH(request) {
  try {
    const { user, error, supabase } = await getAuthUser();
    if (error) return NextResponse.json({ error }, { status: 401 });

    const { id, file_name } = await request.json();

    if (!id || !file_name) {
      return NextResponse.json(
        { error: "Missing id or file_name" },
        { status: 400 }
      );
    }

    // Sanitize and get unique filename
    const sanitizedName = sanitizeFilename(file_name);
    const { filename: uniqueName, wasRenamed } = await getUniqueFilename(
      supabase,
      user.id,
      sanitizedName,
      id // Exclude current asset from duplicate check
    );

    // Update the asset (RLS ensures user can only update their own)
    const { data: asset, error: updateError } = await supabase
      .from("assets")
      .update({ file_name: uniqueName, updated_at: new Date().toISOString() })
      .eq("id", id)
      .eq("user_id", user.id)
      .select()
      .single();

    if (updateError) {
      console.error("Failed to rename asset:", updateError);
      return NextResponse.json(
        { error: "Failed to rename asset" },
        { status: 500 }
      );
    }

    return NextResponse.json({
      asset,
      wasRenamed,
      originalName: wasRenamed ? sanitizedName : undefined,
    });
  } catch (error) {
    console.error("Assets PATCH error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// DELETE - Delete an asset
export async function DELETE(request) {
  try {
    const { user, error, supabase } = await getAuthUser();
    if (error) return NextResponse.json({ error }, { status: 401 });

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json({ error: "Missing asset id" }, { status: 400 });
    }

    // First get the asset to find storage path + bucket
    const { data: asset, error: fetchError } = await supabase
      .from("assets")
      .select("storage_path, file_type")
      .eq("id", id)
      .eq("user_id", user.id)
      .single();

    if (fetchError || !asset) {
      return NextResponse.json({ error: "Asset not found" }, { status: 404 });
    }

    // Delete from storage (videos live in their own bucket)
    const bucket = asset.file_type === "video" ? "videos" : "assets";
    const { error: storageError } = await supabase.storage
      .from(bucket)
      .remove([asset.storage_path]);

    if (storageError) {
      console.error("Storage delete error:", storageError);
      // Continue to delete DB record even if storage fails
    }

    // Delete from database
    const { error: deleteError } = await supabase
      .from("assets")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);

    if (deleteError) {
      console.error("Database delete error:", deleteError);
      return NextResponse.json(
        { error: "Failed to delete asset" },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Assets DELETE error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
