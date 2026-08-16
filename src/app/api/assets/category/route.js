import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

const VALID_CATEGORIES = ["logo", "product", "lifestyle", "people", "hero", "general"];

// PATCH /api/assets/category - Update asset category
export async function PATCH(request) {
  try {
    const { user, error, supabase } = await getAuthUser();

    if (error) {
      return NextResponse.json({ error }, { status: 401 });
    }

    const body = await request.json();
    const { id, asset_category } = body;

    if (!id) {
      return NextResponse.json({ error: "Asset ID is required" }, { status: 400 });
    }

    if (!asset_category) {
      return NextResponse.json({ error: "Category is required" }, { status: 400 });
    }

    // Validate category
    if (!VALID_CATEGORIES.includes(asset_category)) {
      return NextResponse.json(
        { error: `Invalid category. Must be one of: ${VALID_CATEGORIES.join(", ")}` },
        { status: 400 }
      );
    }

    // Update is_logo flag if category is "logo"
    const updates = {
      asset_category,
      is_logo: asset_category === "logo",
      updated_at: new Date().toISOString(),
    };

    const { data, error: updateError } = await supabase
      .from("assets")
      .update(updates)
      .eq("id", id)
      .eq("user_id", user.id)
      .select()
      .single();

    if (updateError) {
      console.error("Failed to update asset category:", updateError);
      return NextResponse.json(
        { error: updateError.message },
        { status: 500 }
      );
    }

    if (!data) {
      return NextResponse.json(
        { error: "Asset not found or access denied" },
        { status: 404 }
      );
    }

    return NextResponse.json({ asset: data });
  } catch (error) {
    console.error("Asset category PATCH error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
