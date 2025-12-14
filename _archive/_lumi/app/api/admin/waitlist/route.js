import { createClient } from "@/utils/supabase/server";
import { NextResponse } from "next/server";

/**
 * GET /api/admin/waitlist
 * Fetches all waitlisted users
 * Requires admin authentication
 */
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

    // Check if user is admin
    const { data: profile, error: profileError } = await supabase
      .from("user_profiles")
      .select("is_admin")
      .eq("user_id", user.id)
      .single();

    if (profileError || !profile?.is_admin) {
      return NextResponse.json(
        { error: "Forbidden - Admin access required" },
        { status: 403 }
      );
    }

    // Fetch all waitlist entries
    const { data: waitlist, error: waitlistError } = await supabase
      .from("waitlist")
      .select("*")
      .order("created_at", { ascending: false });

    if (waitlistError) {
      console.error("Error fetching waitlist:", waitlistError);
      return NextResponse.json(
        { error: "Failed to fetch waitlist data" },
        { status: 500 }
      );
    }

    // Get count
    const count = waitlist?.length || 0;

    return NextResponse.json({
      success: true,
      data: {
        waitlist: waitlist || [],
        count,
      },
    });
  } catch (error) {
    console.error("Waitlist API error:", error);
    return NextResponse.json(
      { error: "Internal server error", details: error.message },
      { status: 500 }
    );
  }
}

