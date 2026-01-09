import { getAuthUser } from "@/lib/utils/withAuth";
import { NextResponse } from "next/server";

/**
 * GET /api/leads/search/[id] - Get search status and leads
 *
 * With Firecrawl, searches complete synchronously in the POST handler.
 * This endpoint just returns the cached results.
 */
export async function GET(request, { params }) {
  const { user, error, supabase } = await getAuthUser();
  if (error) return NextResponse.json({ error }, { status: 401 });

  const { id } = await params;

  try {
    // Get search from DB
    const { data: search, error: searchError } = await supabase
      .from("lead_searches")
      .select("*")
      .eq("id", id)
      .eq("user_id", user.id)
      .single();

    if (searchError || !search) {
      return NextResponse.json({ error: "Search not found" }, { status: 404 });
    }

    // Get leads for this search
    const { data: leads } = await supabase
      .from("leads")
      .select("*")
      .eq("search_id", id)
      .order("created_at", { ascending: false });

    return NextResponse.json({ search, leads: leads || [] });
  } catch (err) {
    console.error("Error fetching search:", err);
    return NextResponse.json(
      { error: err.message || "Failed to fetch search" },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/leads/search/[id] - Update search (rename)
 */
export async function PATCH(request, { params }) {
  const { user, error, supabase } = await getAuthUser();
  if (error) return NextResponse.json({ error }, { status: 401 });

  const { id } = await params;
  const { name } = await request.json();

  try {
    const { data, error: updateError } = await supabase
      .from("lead_searches")
      .update({ name })
      .eq("id", id)
      .eq("user_id", user.id)
      .select()
      .single();

    if (updateError) throw updateError;

    return NextResponse.json({ search: data });
  } catch (err) {
    console.error("Error updating search:", err);
    return NextResponse.json(
      { error: "Failed to update search" },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/leads/search/[id] - Delete a search and all its leads
 */
export async function DELETE(request, { params }) {
  const { user, error, supabase } = await getAuthUser();
  if (error) return NextResponse.json({ error }, { status: 401 });

  const { id } = await params;

  try {
    // Get search to verify ownership
    const { data: search, error: searchError } = await supabase
      .from("lead_searches")
      .select("*")
      .eq("id", id)
      .eq("user_id", user.id)
      .single();

    if (searchError || !search) {
      return NextResponse.json({ error: "Search not found" }, { status: 404 });
    }

    // Delete from DB (leads will cascade delete due to ON DELETE CASCADE)
    const { error: deleteError } = await supabase
      .from("lead_searches")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);

    if (deleteError) throw deleteError;

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("Error deleting search:", err);
    return NextResponse.json(
      { error: "Failed to delete search" },
      { status: 500 }
    );
  }
}
