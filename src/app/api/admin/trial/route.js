/**
 * POST /api/admin/trial — comp a user extra free-trial days, or take comped days
 * back with a negative `days`.
 *
 * This route gates itself, exactly like /api/admin/credits. `src/middleware.js`
 * short-circuits every path under `/api/`, so the `@blot.dev` check that protects
 * the admin PAGES never runs here — `requireAdmin()` is the only thing standing
 * in front of a service-role write that hands out free product.
 *
 * ⚠️ The email is resolved server-side from the userId, never taken from the body.
 * trial_grants is keyed on the normalized email while every admin screen lists
 * people by user_id, so something has to bridge the two. Trusting a client-supplied
 * email would let a malformed (or hand-crafted) request extend a trial for an
 * address that has nothing to do with the account being displayed — and because
 * the row needs no matching auth.users row to exist, it would silently create one.
 */

import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin/requireAdmin";
import { createAdminClient } from "@/services/database/admin";
import { extendTrial } from "@/lib/billing/trialStore";

export const runtime = "nodejs";

/** Wide enough for any real comp, narrow enough that a typo can't grant a decade. */
const MAX_DAYS = 365;

export async function POST(request) {
  const { user, error: authError, status } = await requireAdmin();
  if (authError) return NextResponse.json({ error: authError }, { status });

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const { userId, days } = body || {};
  if (!userId) return NextResponse.json({ error: "Which account?" }, { status: 400 });

  // The form sends a string; coerce here so trialStore's validator stays strict.
  const delta = Math.trunc(Number(typeof days === "string" ? days.trim() : days));
  if (!Number.isFinite(delta) || delta === 0) {
    return NextResponse.json({ error: "Enter a number of days." }, { status: 400 });
  }
  if (Math.abs(delta) > MAX_DAYS) {
    return NextResponse.json(
      { error: `That's more than ${MAX_DAYS} days. Check the number.` },
      { status: 400 },
    );
  }

  const admin = createAdminClient();
  const { data: target, error: lookupError } = await admin.auth.admin.getUserById(userId);
  if (lookupError || !target?.user?.email) {
    return NextResponse.json({ error: "No account with that id." }, { status: 404 });
  }

  const result = await extendTrial({
    email: target.user.email,
    days: delta,
    // ⚠️ Required, not optional. When no trial_grants row exists yet the clock is
    // already reading auth.users.created_at; backfilling the row at now() instead
    // would shove the start date forward and quietly gift a fresh window on top
    // of the comp. See extendTrial.
    accountCreatedAt: target.user.created_at,
  });

  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });

  console.warn(
    `[admin/trial] ${user.email} ${delta > 0 ? "comped" : "removed"} ${Math.abs(delta)} trial days for ${userId} (now ${result.extraDays})`,
  );

  return NextResponse.json({
    ok: true,
    extraDays: result.extraDays,
    startedAt: result.startedAt,
  });
}
