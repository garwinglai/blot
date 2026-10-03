/**
 * One fact in the brand kit's "What Blot knows".
 *
 * PATCH { text } → the owner's own wording of it.
 * DELETE         → removed. Kept as a tombstone, so the next read of their site cannot put it back.
 */
import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

export async function PATCH(request, { params }) {
  const { user, supabase } = await getAuthUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const { text } = await request.json().catch(() => ({}));
  const clean = typeof text === "string" ? text.trim().slice(0, 400) : "";
  if (!clean) return NextResponse.json({ error: "A fact needs text" }, { status: 400 });
  const { error } = await supabase.from("business_facts")
    .update({ text: clean, edited_by_owner: true }).eq("id", id).eq("user_id", user.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(_request, { params }) {
  const { user, supabase } = await getAuthUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const { error } = await supabase.from("business_facts")
    .update({ removed_at: new Date().toISOString() }).eq("id", id).eq("user_id", user.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
