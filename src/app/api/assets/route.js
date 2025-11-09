import { createClient } from "@/utils/supabase/server";
import { NextResponse } from "next/server";

// GET - Fetch all assets for the current user
export async function GET(request) {
  try {
    const supabase = await createClient();

    // Check authentication
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Fetch assets from database
    const { data: assets, error: fetchError } = await supabase
      .from("assets")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });

    if (fetchError) {
      console.error("Fetch assets error:", fetchError);
      return NextResponse.json(
        { error: "Failed to fetch assets" },
        { status: 500 }
      );
    }

    // Get signed URLs for all assets (valid for 1 year)
    const assetsWithUrls = await Promise.all(
      assets.map(async (asset) => {
        const { data: signedUrlData } = await supabase.storage
          .from("assets")
          .createSignedUrl(asset.storage_path, 31536000); // 1 year

        return {
          ...asset,
          url: signedUrlData?.signedUrl || null,
        };
      })
    );

    return NextResponse.json({ assets: assetsWithUrls });
  } catch (error) {
    console.error("Get assets error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// DELETE - Delete an asset
export async function DELETE(request) {
  try {
    const supabase = await createClient();

    // Check authentication
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Get asset ID from request
    const { searchParams } = new URL(request.url);
    const assetId = searchParams.get("id");

    if (!assetId) {
      return NextResponse.json(
        { error: "Asset ID required" },
        { status: 400 }
      );
    }

    // Fetch asset to get storage path
    const { data: asset, error: fetchError } = await supabase
      .from("assets")
      .select("storage_path")
      .eq("id", assetId)
      .eq("user_id", user.id)
      .single();

    if (fetchError || !asset) {
      return NextResponse.json({ error: "Asset not found" }, { status: 404 });
    }

    // Delete from storage
    const { error: storageError } = await supabase.storage
      .from("assets")
      .remove([asset.storage_path]);

    if (storageError) {
      console.error("Storage delete error:", storageError);
      // Continue to delete from database even if storage delete fails
    }

    // Delete from database
    const { error: dbError } = await supabase
      .from("assets")
      .delete()
      .eq("id", assetId)
      .eq("user_id", user.id);

    if (dbError) {
      console.error("Database delete error:", dbError);
      return NextResponse.json(
        { error: "Failed to delete asset" },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Delete asset error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
