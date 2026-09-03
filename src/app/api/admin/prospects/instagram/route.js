/**
 * POST /api/admin/prospects/instagram — resolve one batch of Instagram handles.
 *
 * ⚠️ THIS IS THE ONLY PAID-PER-BUSINESS PATH IN THE FEATURE. One provider call
 * per business, so it is never run automatically — the admin page fires it only
 * when someone presses the button, and only for as many rows as they asked for.
 *
 * Returns: { attempted, resolved, remaining }
 */

import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin/requireAdmin";
import { resolveInstagramBatch } from "@/lib/admin/prospects/resolveInstagram";

export const maxDuration = 300;

export async function POST(request) {
  const { error, status } = await requireAdmin();
  if (error) return NextResponse.json({ error }, { status });

  try {
    const body = await request.json().catch(() => ({}));
    const result = await resolveInstagramBatch(body.listId || null, Number(body.limit) || 8);
    return NextResponse.json(result);
  } catch (err) {
    console.error("[admin/prospects/instagram] error:", err?.message);
    return NextResponse.json({ error: err?.message || "Resolve failed" }, { status: 500 });
  }
}
