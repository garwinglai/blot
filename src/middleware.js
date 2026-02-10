import { NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";

// Early testers allowed to access the platform
// Keep in sync with src/app/auth/callback/route.js
const ALLOWED_EMAILS = [
  "owen@blot.dev",
  "garwing@blot.dev",
  "ianbishop360@gmail.com",
  "yc-demo@blot.dev",
  "team@blot.dev",
];

export async function middleware(request) {
  const { pathname } = request.nextUrl;

  // Always allow: static assets, API routes, auth routes
  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/api/") ||
    pathname.startsWith("/auth/") ||
    pathname.startsWith("/logo") ||
    pathname.startsWith("/images") ||
    pathname.includes(".")
  ) {
    return NextResponse.next();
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

  // Landing page: redirect authenticated users to /home
  if (pathname === "/") {
    if (user) {
      return NextResponse.redirect(new URL("/home", request.url));
    }
    return response;
  }

  // Public pages (no auth required)
  const publicRoutes = ["/privacy", "/terms", "/blog"];
  if (publicRoutes.some((route) => pathname.startsWith(route))) {
    return response;
  }

  // Platform routes: require authentication + allowlist check
  const platformRoutes = ["/home", "/settings", "/brand", "/ads", "/outreach", "/onboarding"];
  const isPlatformRoute = platformRoutes.some((route) => pathname.startsWith(route));

  if (isPlatformRoute) {
    if (!user) {
      return NextResponse.redirect(new URL("/", request.url));
    }
    // Check if user is in the allowed list
    if (!user.email || !ALLOWED_EMAILS.includes(user.email.toLowerCase())) {
      // Sign them out and redirect with error
      await supabase.auth.signOut();
      return NextResponse.redirect(new URL("/?error=not_early_tester", request.url));
    }
    return response;
  }

  // Redirect unknown routes to landing
  return NextResponse.redirect(new URL("/", request.url));
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
