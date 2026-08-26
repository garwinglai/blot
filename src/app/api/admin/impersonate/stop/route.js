/**
 * GET /api/admin/impersonate/stop — hand the browser back to the admin.
 *
 * A GET, and deliberately so: it has to work as a plain link from the banner,
 * and it has to survive the read-only guard that blocks every other write while
 * a visit is open. The worst a forged call can do is end the admin's own visit.
 *
 * It cannot call `requireAdmin()` — mid-visit the session belongs to the user
 * being viewed, not to an admin. The gate is possession of the httpOnly stash
 * cookie, which only this feature's start route can set.
 */

import { NextResponse } from "next/server";
import { endVisit } from "@/lib/admin/impersonationSession";
import { readVisit } from "@/lib/admin/impersonation";
import { withSessionCookies } from "@/lib/utils/sessionCookies";
import { safeRedirect } from "@/lib/utils/safeRedirect";
import { logEvent } from "@/lib/utils/eventLog";

export const runtime = "nodejs";

export async function GET(request) {
  const visit = readVisit(request.cookies);

  // Scratch response purely so the session swap has somewhere to write its
  // cookies; they get copied onto the redirect that actually goes back.
  const scratch = new NextResponse(null);
  const { restored } = await endVisit({ request, response: scratch });

  if (visit) {
    await logEvent({
      level: "info",
      source: "admin-impersonation",
      eventType: restored ? "impersonation.stop" : "impersonation.stop_no_restore",
      message: restored
        ? `Left ${visit.email}'s account`
        : `Left ${visit.email}'s account but the admin session could not be restored`,
      context: { expired: visit.expired },
      userId: visit.userId || null,
    });
  }

  // `next` only ever comes from middleware bouncing an /admin request, so an
  // unsafe or off-admin value falls back rather than becoming a redirector.
  const asked = safeRedirect(new URL(request.url).searchParams.get("next"), "/admin/users");
  const back = restored
    ? asked.startsWith("/admin")
      ? asked
      : "/admin/users"
    : "/admin/login";

  return withSessionCookies(scratch, NextResponse.redirect(new URL(back, request.url)));
}
