import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

/**
 * GET /api/ads/[id]
 * Get a single ad by ID
 */
export async function GET(request, { params }) {
  const { user, error, supabase } = await getAuthUser();
  if (error) return NextResponse.json({ error }, { status: 401 });

  try {
    const { id } = await params;

    const { data: ad, error: fetchError } = await supabase
      .from("generated_ads")
      .select("*")
      .eq("id", id)
      .eq("user_id", user.id)
      .single();

    if (fetchError) {
      if (fetchError.code === "PGRST116") {
        return NextResponse.json({ error: "Ad not found" }, { status: 404 });
      }
      throw fetchError;
    }

    return NextResponse.json({ ad });
  } catch (err) {
    console.error("Error fetching ad:", err);
    return NextResponse.json(
      { error: err.message || "Failed to fetch ad" },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/ads/[id]
 * Update an ad (title, status)
 */
export async function PATCH(request, { params }) {
  const { user, error, supabase } = await getAuthUser();
  if (error) return NextResponse.json({ error }, { status: 401 });

  try {
    const { id } = await params;
    const updates = await request.json();

    // Only allow updating specific fields
    const allowedFields = ["title", "status"];
    const filteredUpdates = Object.fromEntries(
      Object.entries(updates).filter(([key]) => allowedFields.includes(key))
    );

    if (Object.keys(filteredUpdates).length === 0) {
      return NextResponse.json(
        { error: "No valid fields to update" },
        { status: 400 }
      );
    }

    const { data: ad, error: updateError } = await supabase
      .from("generated_ads")
      .update({ ...filteredUpdates, updated_at: new Date().toISOString() })
      .eq("id", id)
      .eq("user_id", user.id)
      .select()
      .single();

    if (updateError) throw updateError;

    return NextResponse.json({ ad });
  } catch (err) {
    console.error("Error updating ad:", err);
    return NextResponse.json(
      { error: err.message || "Failed to update ad" },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/ads/[id]
 * Delete an ad and its storage files
 */
export async function DELETE(request, { params }) {
  const { user, error, supabase } = await getAuthUser();
  if (error) return NextResponse.json({ error }, { status: 401 });

  try {
    const { id } = await params;

    // First get the ad to check ownership and get storage path
    const { data: ad, error: fetchError } = await supabase
      .from("generated_ads")
      .select("*")
      .eq("id", id)
      .eq("user_id", user.id)
      .single();

    if (fetchError) {
      if (fetchError.code === "PGRST116") {
        return NextResponse.json({ error: "Ad not found" }, { status: 404 });
      }
      throw fetchError;
    }

    // Delete from storage if exists
    if (ad.storage_path) {
      const folderPath = `ads/${user.id}/${id}`;
      const { data: files } = await supabase.storage
        .from("assets")
        .list(folderPath);

      if (files?.length > 0) {
        const filePaths = files.map((f) => `${folderPath}/${f.name}`);
        await supabase.storage.from("assets").remove(filePaths);
      }
    }

    // Delete ad record (layers will cascade delete)
    const { error: deleteError } = await supabase
      .from("generated_ads")
      .delete()
      .eq("id", id);

    if (deleteError) throw deleteError;

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("Error deleting ad:", err);
    return NextResponse.json(
      { error: err.message || "Failed to delete ad" },
      { status: 500 }
    );
  }
}
