/**
 * POST /api/admin/prospects/sweep — run one batch of advertiser discovery.
 *
 * Body: { listId, state?: { keywordIndex, page, cursor }, target?: number }
 * Returns: { state, total, added, done, exhausted, keyword }
 *
 * The client loops on this, passing back the state it was handed, until `done`.
 * Batching is a hard requirement, not a style choice — see sweepProspects.js.
 */

import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin/requireAdmin";
import { sweepBatch } from "@/lib/admin/prospects/sweepProspects";

export const maxDuration = 300;

export async function POST(request) {
  // ⚠️ middleware SKIPS /api/, so this gate is the only thing protecting the
  // route. Without it the sweep is a public endpoint that spends our money.
  const { error, status } = await requireAdmin();
  if (error) return NextResponse.json({ error }, { status });

  try {
    const body = await request.json().catch(() => ({}));
    const target = Math.min(Math.max(Number(body.target) || 1000, 1), 5000);
    if (!body.listId) return NextResponse.json({ error: "listId required" }, { status: 400 });
    const result = await sweepBatch(body.listId, body.state || {}, target);
    return NextResponse.json(result);
  } catch (err) {
    console.error("[admin/prospects/sweep] error:", err?.message);
    return NextResponse.json({ error: err?.message || "Sweep failed" }, { status: 500 });
  }
}
