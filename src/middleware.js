import { NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { isAdminEmail } from "@/lib/admin/isAdminEmail";
import { guardVisit } from "@/lib/admin/visitGuard";
// Guarded routes are resolved BEFORE the static-asset escape hatch below,
// because that hatch lets through any path containing a dot and a dot is
// perfectly legal inside a dynamic segment — without this ordering,
// `/home/x.y` or `/admin/x.y` would skip the session check entirely.
import { isGuarded } from "@/lib/utils/guardedRoutes";
import { isBotIdProxy } from "@/lib/utils/botIdProxy";
import { withSessionCookies } from "@/lib/utils/sessionCookies";
import { safeRedirect } from "@/lib/utils/safeRedirect";
import { signInPath } from "@/lib/utils/signInPath";
import { readSessionUser } from "@/lib/utils/readSessionUser";

export async function middleware(request) {
  const { pathname } = request.nextUrl;

  // Framework internals.
  if (pathname.startsWith("/_next")) return NextResponse.next();

  /**
   * BotID's own traffic, rewritten to Vercel's bot-protection API by
   * `withBotId()`. Nothing under this prefix is ours, and the catch-all at the
   * bottom of this function would 307 it to the landing page — which stops the
   * challenge completing and makes `checkBotId()` reject every real visitor.
   * See botIdProxy.js for the whole failure.
   *
   * ⚠️ AHEAD OF guardVisit TOO, and not by accident. The verification endpoints
   * are POSTs, so a read-only admin visit would otherwise 403 them into exactly
   * the same "everyone is a bot" state.
   */
  if (isBotIdProxy(pathname)) return NextResponse.next();

  // An admin looking at a user's account may only look. This must run BEFORE
  // the /api/ hatch below: every mutation in this app is an API call, so
  // guarding after that hatch would guard nothing.
  const blocked = guardVisit(request);
  if (blocked) return blocked;

  // API routes (which gate themselves — middleware never runs auth for them)
  // and the OAuth callback.
  if (pathname.startsWith("/api/") || pathname.startsWith("/auth/")) {
    return NextResponse.next();
  }

  // Static assets and public files. Guarded routes are deliberately excluded:
  // nothing under /public collides with a guarded prefix, so a dotted path there
  // is a page request, not an asset.
  if (
    !isGuarded(pathname) &&
    (pathname.startsWith("/logo") ||
      pathname.startsWith("/images") ||
      // Social-share card images (Open Graph / Twitter). Scrapers fetch these
      // directly, so they must never be bounced to the auth redirect.
      pathname === "/opengraph-image" ||
      pathname === "/twitter-image" ||
      pathname.includes("."))
  ) {
    return NextResponse.next();
  }

  // OAuth code can land on the Site URL (root) instead of /auth/callback,
  // depending on how Supabase resolves the redirect. Forward it to the callback
  // route, which exchanges the code for a session. The PKCE verifier cookie is
  // same-origin, so it survives this hop.
  if (pathname === "/" && request.nextUrl.searchParams.has("code")) {
    const callbackUrl = new URL("/auth/callback", request.url);
    callbackUrl.search = request.nextUrl.search;
    return NextResponse.redirect(callbackUrl);
  }

  // Create Supabase client for auth checking
  let response = NextResponse.next({
    request: { headers: request.headers },
  });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) => {
            request.cookies.set(name, value);
            response.cookies.set(name, value, options);
          });
        },
      },
    }
  );

  // Get current user. This is also what refreshes an expired access token, and
  // the new tokens land on `response` — so every redirect below must carry them
  // over or the browser keeps a refresh token the server already rotated away.
  //
  // `authUnavailable` means we could not reach Supabase at all, which is NOT the
  // same as signed out even though both arrive here as a null user. It changes
  // only what the sign-in page is told to say; the access rules below are
  // identical either way.
  const { user, unavailable: authUnavailable } = await readSessionUser(supabase);

  const redirect = (url) => withSessionCookies(response, NextResponse.redirect(url));

  // Admin routes: require @blot.dev email
  if (pathname.startsWith("/admin")) {
    if (pathname.startsWith("/admin/login")) return response;
    if (!user) {
      const loginUrl = new URL("/admin/login", request.url);
      loginUrl.searchParams.set("next", pathname + request.nextUrl.search);
      return redirect(loginUrl);
    }
    if (!isAdminEmail(user.email)) {
      return redirect(new URL("/", request.url));
    }
    return response;
  }

  // Landing page: redirect verified users to /home always; show error only for unconfirmed/unauthenticated
  //
  // ⚠️ /signup RIDES ALONG HERE, and it has to. Sign-up moved off the landing
  // page onto its own route, and a signed-in visitor has no more business on a
  // create-account form than on the marketing page — without this they get
  // offered an account they already have. It sits above the publicRoutes hatch
  // below on purpose: /signup must be reachable signed OUT, and unreachable
  // signed in, which is a different question from whether it needs auth.
  if (pathname === "/" || pathname === "/signup") {
    const hasAuthError = request.nextUrl.searchParams.has("error");
    if (user && (user.email_confirmed_at || !hasAuthError)) {
      // A session that outlived the bounce still honours the deep link the user
      // was originally after, so a stale tab reload lands on the right page.
      // A next aimed back at this page (including one nesting another next)
      // would only bounce here again, so those collapse to /home.
      const next = new URL(
        safeRedirect(request.nextUrl.searchParams.get("next"), "/home"),
        request.url
      );
      return redirect(next.pathname === "/" ? new URL("/home", request.url) : next);
    }
    return response;
  }

  // Public pages (no auth required)
  // ⚠️ /signup is public and MUST stay in this list. It is the one page a
  // signed-out stranger is sent to on purpose, so guarding it would bounce every
  // new visitor to the landing page the CTA just took them off. Signed-IN
  // visitors never reach this line: the block above sends them to /home.
  // ⚠️ /start IS THE PRE-SIGNUP ONBOARDING AND IT MUST WORK IN BOTH STATES.
  // A stranger reaches it from every "Sign up" CTA, so it has to be public. But
  // it is deliberately NOT in the signed-in bounce above with "/" and "/signup":
  // someone who creates their account midway through (to connect Meta) comes
  // straight back here to finish, and bouncing them to /home would strand them
  // on a flow they were three steps from the end of.
  // ⚠️ /tools IS PUBLIC AND STAYS PUBLIC IN BOTH DIRECTIONS. The free tools are
  // a marketing surface for strangers, so they obviously have to work signed out.
  // But unlike "/" and "/signup" they are deliberately NOT in the signed-in
  // bounce above: an existing customer who is sent a report link, or who wants to
  // check a page without opening a campaign, has a perfectly good reason to be
  // here, and redirecting them to /home would break every emailed report URL the
  // moment its owner logs in.
  // ⚠️ /oauth-callback IS PUBLIC BECAUSE THE POPUP MUST REPORT BACK EITHER WAY.
  // It reads four query parameters and echoes them to an opener on this origin,
  // so there is nothing here to protect. Behind auth, a popup whose session
  // cookie went missing would land on a login screen and the connection that
  // already succeeded server-side would never reach the page that asked for it.
  // ⚠️ /apply IS PUBLIC AND MUST STAY IN THIS LIST. Unknown routes fall through
  // to the catch-all redirect at the bottom of this function, so leaving it out
  // does not 404 the giveaway page — it silently 302s every visitor to the
  // landing page, including the paid ones, and the page looks like it was never
  // deployed. It is deliberately NOT in the signed-in bounce above with "/" and
  // "/signup" either: an existing customer forwarding the link to a friend has to
  // be able to open it and see what they are sending.
  const publicRoutes = ["/privacy", "/terms", "/blog", "/landing", "/signup", "/start", "/tools", "/apply", "/oauth-callback"];
  if (publicRoutes.some((route) => pathname.startsWith(route))) {
    return response;
  }

  // Platform routes: require authentication. Same list the static-asset hatch
  // above consults, so a route can never be guarded in one place and not the other.
  if (isGuarded(pathname)) {
    const target = pathname + request.nextUrl.search;
    if (!user) {
      // Same bounce either way — we cannot serve a guarded page to a request we
      // could not verify. But an outage is not a sign-out, and telling someone
      // they were signed out when the network dropped sends them hunting for a
      // password problem that does not exist.
      return redirect(
        new URL(signInPath(target, authUnavailable ? "auth_unreachable" : undefined), request.url),
      );
    }
    if (!user.email_confirmed_at) {
      return redirect(new URL(signInPath(target, "email_not_confirmed"), request.url));
    }
    return response;
  }

  // Redirect unknown routes to landing
  return redirect(new URL("/", request.url));
}

export const config = {
  /**
   * ⚠️ THE BotID PREFIX IS EXCLUDED HERE AS WELL AS INSIDE THE FUNCTION, AND THE
   * DUPLICATION IS DELIBERATE. This keeps middleware off BotID's path entirely,
   * including the Supabase round trip it would otherwise make on every challenge
   * request. The check in the function is the one that is unit tested, and the
   * one that still holds if anyone rewrites this pattern.
   *
   * ⚠️ IT MATCHES ON THE FIRST UUID ALONE, so it is deliberately WIDER than
   * isBotIdProxy: a near miss like `<prefix>-decoy/fp` skips middleware here and
   * answers 404, where the function would have redirected it to the landing
   * page. Safe rather than sloppy — no route exists under this prefix except
   * BotID's own rewrites, and the app's only catch-all is under /home, which
   * nothing starting with a UUID can reach. Narrowing it would need a
   * segment-boundary lookahead, and an invalid matcher takes middleware down
   * across the whole app.
   */
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|149e9513-01fa-4fb0-aad4-566afd725d1b).*)",
  ],
};
