import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

/**
 * GET /api/ads
 * List all ads for the authenticated user
 */
export async function GET(request) {
  const { user, error, supabase } = await getAuthUser();
  if (error) return NextResponse.json({ error }, { status: 401 });

  try {
    const { searchParams } = new URL(request.url);
    const limit = parseInt(searchParams.get("limit") || "20", 10);
    const offset = parseInt(searchParams.get("offset") || "0", 10);
    const status = searchParams.get("status");

    let query = supabase
      .from("generated_ads")
      .select("*", { count: "exact" })
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .range(offset, offset + limit - 1);

    // Filter by status if provided
    if (status) {
      query = query.eq("status", status);
    }

    const { data: ads, error: fetchError, count } = await query;

    if (fetchError) throw fetchError;

    return NextResponse.json({
      ads,
      total: count,
      limit,
      offset,
    });
  } catch (err) {
    console.error("Error fetching ads:", err);
    return NextResponse.json(
      { error: err.message || "Failed to fetch ads" },
      { status: 500 }
    );
  }
}
