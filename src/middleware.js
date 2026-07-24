import { NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";

export async function middleware(request) {
  const { pathname } = request.nextUrl;

  // Always allow: static assets, API routes, auth routes
  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/api/") ||
    pathname.startsWith("/auth/") ||
    pathname.startsWith("/logo") ||
    pathname.startsWith("/images") ||
    // Social-share card images (Open Graph / Twitter). Scrapers fetch these
    // directly, so they must never be bounced to the auth redirect.
    pathname === "/opengraph-image" ||
    pathname === "/twitter-image" ||
    pathname.includes(".")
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
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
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

  // Get current user
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Admin routes: require @blot.dev email
  if (pathname.startsWith("/admin")) {
    if (pathname.startsWith("/admin/login")) return response;
    if (!user) {
      const loginUrl = new URL("/admin/login", request.url);
      loginUrl.searchParams.set("next", pathname + request.nextUrl.search);
      return NextResponse.redirect(loginUrl);
    }
    if (!user.email?.endsWith("@blot.dev")) {
      return NextResponse.redirect(new URL("/", request.url));
    }
    return response;
  }

  // Landing page: redirect verified users to /home always; show error only for unconfirmed/unauthenticated
  if (pathname === "/") {
    if (user && user.email_confirmed_at) {
      return NextResponse.redirect(new URL("/home", request.url));
    }
    const hasAuthError = request.nextUrl.searchParams.has("error");
    if (user && !hasAuthError) {
      return NextResponse.redirect(new URL("/home", request.url));
    }
    return response;
  }

  // Public pages (no auth required)
  const publicRoutes = ["/privacy", "/terms", "/blog", "/landing"];
  if (publicRoutes.some((route) => pathname.startsWith(route))) {
    return response;
  }

  // Platform routes: require authentication
  // /design-preview is the temporary Phase 5 plan-brief design preview surface;
  // remove from this list when /design-preview is deleted.
  const platformRoutes = ["/home", "/settings", "/documentation", "/brand", "/ads", "/outreach", "/onboarding", "/design-preview"];
  const isPlatformRoute = platformRoutes.some((route) => pathname.startsWith(route));

  if (isPlatformRoute) {
    if (!user) {
      return NextResponse.redirect(new URL("/", request.url));
    }
    if (!user.email_confirmed_at) {
      return NextResponse.redirect(new URL("/?error=email_not_confirmed", request.url));
    }
    return response;
  }

  // Redirect unknown routes to landing
  return NextResponse.redirect(new URL("/", request.url));
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
