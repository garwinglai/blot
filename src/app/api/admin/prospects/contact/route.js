/**
 * POST /api/admin/prospects/contact — tick or untick one outreach checkbox.
 *
 * Body: { pageId, field, value }
 * Returns the row's new contact columns, so the UI reconciles against what was
 * actually stored rather than trusting its own optimistic guess.
 *
 * Free: no provider calls, just a write.
 */

import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin/requireAdmin";
import { setContact } from "@/lib/admin/prospects/contactStore";

export async function POST(request) {
  const { error, status } = await requireAdmin();
  if (error) return NextResponse.json({ error }, { status });

  try {
    const { pageId, field, value } = await request.json();
    if (!pageId || !field) {
      return NextResponse.json({ error: "pageId and field required" }, { status: 400 });
    }
    return NextResponse.json({ contact: await setContact(pageId, field, value) });
  } catch (err) {
    console.error("[admin/prospects/contact] error:", err?.message);
    return NextResponse.json({ error: err?.message || "Update failed" }, { status: 500 });
  }
}
