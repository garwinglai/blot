import { getAuthUser } from "@/lib/utils/withAuth";
import { NextResponse } from "next/server";

/**
 * DELETE /api/leads/[id] - Delete a single lead
 */
export async function DELETE(request, { params }) {
  const { user, error, supabase } = await getAuthUser();
  if (error) return NextResponse.json({ error }, { status: 401 });

  const { id } = await params;

  try {
    // Verify ownership and delete
    const { error: deleteError } = await supabase
      .from("leads")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);

    if (deleteError) throw deleteError;

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("Error deleting lead:", err);
    return NextResponse.json(
      { error: "Failed to delete lead" },
      { status: 500 }
    );
  }
}
