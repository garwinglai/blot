import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

/**
 * PATCH /api/assets/[id]/price
 * Update the price_cents for a single asset.
 */
export async function PATCH(request, { params }) {
  try {
    const { user, error, supabase } = await getAuthUser();

    if (error || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const { priceCents } = await request.json();

    // Validate: must be null or non-negative integer
    if (priceCents !== null && priceCents !== undefined) {
      if (!Number.isInteger(priceCents) || priceCents < 0) {
        return NextResponse.json(
          { error: "priceCents must be a non-negative integer or null" },
          { status: 400 }
        );
      }
    }

    const { error: updateError } = await supabase
      .from("assets")
      .update({ price_cents: priceCents ?? null })
      .eq("id", id)
      .eq("user_id", user.id);

    if (updateError) {
      console.error("[Price Update] Failed:", updateError);
      return NextResponse.json({ error: "Failed to update price" }, { status: 500 });
    }

    return NextResponse.json({ success: true, price_cents: priceCents ?? null });
  } catch (err) {
    console.error("[Price Update] Error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
