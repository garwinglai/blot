/**
 * What an admin is allowed to do while inside a user's account: look.
 *
 * Every mutation in this app is an API call, and `src/middleware.js` short
 * circuits `/api/` before it authenticates anything — so this has to run ahead
 * of that hatch or it guards nothing. It deliberately touches no database and
 * calls no Supabase: a cookie and a verb are all it needs, and it runs on every
 * request in the app.
 *
 * Kept out of middleware.js so it can be unit tested directly.
 */
import { NextResponse } from "next/server";
import { STASH_COOKIE, readVisit } from "./impersonation";

const EXIT_PATH = "/api/admin/impersonate/stop";
const READ_ONLY_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

const exitTo = (request, next) =>
  NextResponse.redirect(
    new URL(`${EXIT_PATH}?next=${encodeURIComponent(next)}`, request.url)
  );

/**
 * @returns {import("next/server").NextResponse|null} a response that ends the
 * request, or null to let it continue.
 */
export function guardVisit(request) {
  // The httpOnly stash is the flag, never the JS-readable one — a page script
  // can delete what it can read, and read-only shouldn't be that easy to shed.
  if (!request.cookies.get(STASH_COOKIE)) return null;

  const { pathname } = request.nextUrl;
  // The way out can't be behind the guard.
  if (pathname.startsWith("/api/admin/impersonate")) return null;

  const isApi = pathname.startsWith("/api/");
  const visit = readVisit(request.cookies);

  // A lapsed visit still holds the user's session in this browser, so it gets
  // unwound rather than ignored.
  if (!visit || visit.expired) {
    if (isApi) return NextResponse.json({ error: "Admin view expired." }, { status: 403 });
    return exitTo(request, "/admin/users");
  }

  // Walking back into /admin mid-visit would bounce off the @blot.dev check as
  // the user and read like a broken admin panel. Hand the session back first.
  if (!isApi && (pathname === "/admin" || pathname.startsWith("/admin/"))) {
    return exitTo(request, pathname);
  }

  if (!READ_ONLY_METHODS.has(request.method)) {
    return NextResponse.json(
      { error: "Read-only admin view. Exit this account to make changes." },
      { status: 403 }
    );
  }

  return null;
}
