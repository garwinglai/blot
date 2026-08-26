/**
 * Swapping which account this browser is signed into, and swapping back.
 *
 * There is no Supabase admin API for "mint a session as this user", so we do
 * what a magic-link login does, minus the email: generate the link server-side
 * and redeem the token ourselves. The user's own sessions are untouched — this
 * adds one, it never revokes theirs.
 */
import { createAdminClient } from "@/services/database/admin";
import { createRouteClient } from "@/services/database/route";
import { isAdminEmail } from "./isAdminEmail";
import {
  STASH_COOKIE,
  FLAG_COOKIE,
  MAX_MINUTES,
  encodeCookie,
  decodeCookie,
  cookieOptions,
  clearVisitCookies,
} from "./impersonation";

export async function beginVisit({ request, response, targetUserId }) {
  // Nesting would overwrite the stash with the *target's* tokens and strand the
  // admin session for good, so a second start is refused rather than layered.
  if (request.cookies.get(STASH_COOKIE)) return { error: "Already viewing an account. Exit first." };
  if (!targetUserId) return { error: "No user given." };

  const supabase = createRouteClient(request, response);
  const admin = createAdminClient();

  // Read the admin's own tokens before anything can overwrite them. No way back
  // means no going in.
  const { data: { session: adminSession } } = await supabase.auth.getSession();
  if (!adminSession?.refresh_token) return { error: "No admin session to come back to." };

  const { data: found, error: lookupError } = await admin.auth.admin.getUserById(targetUserId);
  const target = found?.user;
  if (lookupError || !target?.email) return { error: "That account doesn't exist." };
  if (target.id === adminSession.user?.id) return { error: "That's your own account." };
  if (isAdminEmail(target.email)) return { error: "Admin accounts can't be viewed this way." };

  const { data: link, error: linkError } = await admin.auth.admin.generateLink({
    type: "magiclink",
    email: target.email,
  });
  const tokenHash = link?.properties?.hashed_token;
  if (linkError || !tokenHash) return { error: linkError?.message || "Could not open that account." };

  const { error: signInError } = await supabase.auth.verifyOtp({
    token_hash: tokenHash,
    type: link.properties.verification_type || "magiclink",
  });
  if (signInError) return { error: signInError.message };

  response.cookies.set(
    STASH_COOKIE,
    encodeCookie({ at: adminSession.access_token, rt: adminSession.refresh_token }),
    cookieOptions(true)
  );
  response.cookies.set(
    FLAG_COOKIE,
    encodeCookie({
      email: target.email,
      userId: target.id,
      exp: Date.now() + MAX_MINUTES * 60_000,
    }),
    cookieOptions(false)
  );

  return { target: { id: target.id, email: target.email } };
}

export async function endVisit({ request, response }) {
  const stash = decodeCookie(request.cookies.get(STASH_COOKIE)?.value);
  clearVisitCookies(response);
  if (!stash?.rt) return { restored: false };

  const supabase = createRouteClient(request, response);
  const { error } = await supabase.auth.setSession({
    access_token: stash.at,
    refresh_token: stash.rt,
  });
  // setSession failing leaves the *user's* cookies in place, which would be an
  // unbannered session in someone else's account. Drop them by hand instead —
  // locally, so the user isn't signed out of their own devices.
  if (error) {
    for (const c of request.cookies.getAll()) {
      if (c.name.startsWith("sb-")) response.cookies.set(c.name, "", { path: "/", maxAge: 0 });
    }
  }
  return { restored: !error };
}
