/**
 * POST /api/admin/credits — manually add credits to a user's purchased pool, or
 * remove them (a negative `credits`).
 *
 * This route gates itself. `src/middleware.js` short-circuits every path under
 * `/api/`, so the `@blot.dev` check that protects the admin PAGES never runs
 * here — `requireAdmin()` is the only thing standing in front of a service-role
 * credit mint, and now in front of taking credits off an account too.
 */

import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin/requireAdmin";
import { grantAdminCredits } from "@/lib/billing/adminGrant";

export const runtime = "nodejs";

export async function POST(request) {
  const { user, error: authError, status } = await requireAdmin();
  if (authError) return NextResponse.json({ error: authError }, { status });

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const { userId, credits, note } = body || {};
  // Coerce here rather than in the lib: the form sends a string, and the lib's
  // validator is deliberately strict about types so it can be trusted anywhere.
  const amount = typeof credits === "string" ? Number(credits.trim()) : credits;

  const result = await grantAdminCredits({
    userId,
    credits: amount,
    note,
    grantedBy: user.email,
  });

  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });

  // `applied` is what actually moved — a removal larger than the balance is
  // clamped, so echoing `credits` back would report a withdrawal that didn't
  // happen.
  return NextResponse.json({
    ok: true,
    balance: result.balance,
    applied: result.applied,
    requested: result.requested,
  });
}
