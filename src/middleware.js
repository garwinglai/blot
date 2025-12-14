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
  const publicRoutes = ["/privacy", "/terms"];
  if (publicRoutes.some((route) => pathname.startsWith(route))) {
    return response;
  }

  // Platform routes: require authentication
  const platformRoutes = ["/home", "/settings", "/brand", "/ads", "/outreach", "/onboarding"];
  const isPlatformRoute = platformRoutes.some((route) => pathname.startsWith(route));

  if (isPlatformRoute) {
    // In development, allow access without auth for easier testing
    if (process.env.NODE_ENV === "development") {
      return response;
    }

    // In production, require auth
    if (!user) {
      return NextResponse.redirect(new URL("/", request.url));
    }
    return response;
  }

  // Redirect unknown routes to landing
  return NextResponse.redirect(new URL("/", request.url));
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
