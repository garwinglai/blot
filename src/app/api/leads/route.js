import { getAuthUser } from "@/lib/utils/withAuth";
import { NextResponse } from "next/server";

/**
 * GET /api/leads - List user's leads with optional search_id filter
 */
export async function GET(request) {
  const { user, error, supabase } = await getAuthUser();
  if (error) return NextResponse.json({ error }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const searchId = searchParams.get("search_id");

  try {
    // Get lead searches
    const { data: searches, error: searchesError } = await supabase
      .from("lead_searches")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });

    if (searchesError) throw searchesError;

    // Get leads (optionally filtered by search_id)
    let leadsQuery = supabase
      .from("leads")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });

    if (searchId) {
      leadsQuery = leadsQuery.eq("search_id", searchId);
    }

    const { data: leads, error: leadsError } = await leadsQuery;
    if (leadsError) throw leadsError;

    return NextResponse.json({ searches, leads });
  } catch (err) {
    console.error("Error fetching leads:", err);
    return NextResponse.json(
      { error: "Failed to fetch leads" },
      { status: 500 }
    );
  }
}
