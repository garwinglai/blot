/**
 * Report that the address autocomplete widget failed to load.
 *
 * ⚠️ WHY A ROUTE EXISTS FOR ONE EVENT. Google Places runs in the browser on a
 * referrer-restricted key, so it can fail for reasons the server never sees: a
 * console misconfiguration (which silently broke every production address entry
 * until 2026-08-16, because blot.dev redirects to www.blot.dev and only the bare
 * domain was allow-listed), an ad-blocker, a CSP, a flaky network. When it fails
 * the field quietly degrades to typing, and a typed address has no coordinates,
 * so it can never target anything.
 *
 * We chose NOT to build a server-side geocoder for this, on the grounds that city
 * targeting now covers the same need without coordinates. That was a judgement
 * call made without data. This is the data: if real users hit this often, the
 * geocoder earns its keep; if they never do, it stays unbuilt.
 *
 * ⚠️ DELIBERATELY NOT A GENERAL LOG SINK. It accepts one event type and one short
 * reason string, requires a session, and records nothing the caller chooses beyond
 * that — a general client-side logging endpoint would be an open write into
 * event_logs for anyone with an account.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { logEvent } from "@/lib/utils/eventLog";

export async function POST(request) {
  const { user, error: authError } = await getAuthUser();
  if (authError) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let reason = "";
  let surface = "";
  try {
    const body = await request.json();
    // Truncated hard: this is a Google error string, not free-form user input,
    // and it has no business being long enough to bloat the table.
    reason = String(body?.reason || "").slice(0, 200);
    surface = String(body?.surface || "").slice(0, 60);
  } catch {
    reason = "";
  }

  await logEvent({
    level: "warn",
    source: "address-autocomplete",
    eventType: "places.load_failed",
    message: "Address autocomplete fell back to plain text entry",
    context: { reason: reason || "unknown", surface: surface || "unknown" },
    userId: user.id,
  });

  return NextResponse.json({ ok: true });
}
