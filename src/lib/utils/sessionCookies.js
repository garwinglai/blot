/**
 * Carries Supabase session cookies from one response onto another.
 *
 * Middleware calls `supabase.auth.getUser()`, which silently rotates an expired
 * access token and writes the new tokens onto the response it was handed. If we
 * then answer with a *different* response (every redirect builds a fresh one),
 * those Set-Cookie headers never reach the browser, so the client keeps a
 * refresh token the server already rotated away. Supabase honours a rotated
 * token for a short grace window, which is why this usually still works — until
 * a cold start or slow hop outruns the window and the user is silently signed
 * out. Copying the cookies over closes that hole.
 *
 * Kept out of middleware.js so it can be unit tested directly.
 *
 * @param {import("next/server").NextResponse} source - The response the Supabase client wrote to.
 * @param {import("next/server").NextResponse} target - The response actually being returned.
 * @returns {import("next/server").NextResponse} `target`, for chaining.
 */
export function withSessionCookies(source, target) {
  for (const cookie of source.cookies.getAll()) {
    target.cookies.set(cookie);
  }
  return target;
}
