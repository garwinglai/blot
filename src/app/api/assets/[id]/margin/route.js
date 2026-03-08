import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

/**
 * PATCH /api/assets/[id]/margin
 * Update the margin_percent for a single asset.
 */
export async function PATCH(request, { params }) {
  try {
    const { user, error, supabase } = await getAuthUser();

    if (error || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const { marginPercent } = await request.json();

    if (marginPercent !== null && marginPercent !== undefined) {
      const val = Number(marginPercent);
      if (isNaN(val) || val < 0 || val > 100) {
        return NextResponse.json(
          { error: "marginPercent must be between 0 and 100, or null" },
          { status: 400 }
        );
      }
    }

    const { error: updateError } = await supabase
      .from("assets")
      .update({ margin_percent: marginPercent ?? null })
      .eq("id", id)
      .eq("user_id", user.id);

    if (updateError) {
      console.error("[Margin Update] Failed:", updateError);
      return NextResponse.json({ error: "Failed to update margin" }, { status: 500 });
    }

    return NextResponse.json({ success: true, margin_percent: marginPercent ?? null });
  } catch (err) {
    console.error("[Margin Update] Error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
