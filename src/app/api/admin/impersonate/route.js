/**
 * POST /api/admin/impersonate — sign this browser into a user's account so an
 * admin can see Blot exactly as they see it.
 *
 * This route gates itself. `src/middleware.js` short-circuits every path under
 * `/api/`, so the `@blot.dev` check that protects the admin PAGES never runs
 * here — `requireAdmin()` is the only thing standing in front of a session mint
 * for an arbitrary account.
 *
 * The visit is read-only: middleware refuses every non-GET request for as long
 * as the stash cookie this sets is present. That is what makes the visit
 * invisible to the user — there is no request that can leave a mark on their
 * account, their credits, or their ad spend.
 */

import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin/requireAdmin";
import { beginVisit } from "@/lib/admin/impersonationSession";
import { logEvent } from "@/lib/utils/eventLog";

export const runtime = "nodejs";

export async function POST(request) {
  const { user: admin, error: authError, status } = await requireAdmin();
  if (authError) return NextResponse.json({ error: authError }, { status });

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  // beginVisit writes the swapped session onto this response, so it has to
  // exist before the swap. On failure it is dropped unused and no cookie moves.
  const response = NextResponse.json({ ok: true });
  const { target, error } = await beginVisit({
    request,
    response,
    targetUserId: body?.userId,
  });

  if (error) return NextResponse.json({ error }, { status: 400 });

  await logEvent({
    level: "info",
    source: "admin-impersonation",
    eventType: "impersonation.start",
    message: `${admin.email} opened ${target.email}'s account (read-only)`,
    context: { admin_email: admin.email },
    userId: target.id,
  });

  return response;
}
