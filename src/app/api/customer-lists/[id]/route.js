/**
 * DELETE /api/customer-lists/:id — remove a saved customer list.
 *
 * Deletes the DB row. If the list was uploaded to Meta, the Meta custom
 * audience is left in place (Meta owns that artifact and the user can
 * remove it from Ads Manager). RLS scopes the delete to the owner.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

export async function DELETE(_request, { params }) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    if (!id) {
      return NextResponse.json({ error: "List id required" }, { status: 400 });
    }

    const { error } = await supabase
      .from("customer_lists")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);

    if (error) {
      console.error("[customer-lists DELETE] DB error:", error);
      return NextResponse.json({ error: "Failed to delete list" }, { status: 500 });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[customer-lists DELETE] error:", err);
    return NextResponse.json({ error: err?.message || "Failed to delete list" }, { status: 500 });
  }
}
