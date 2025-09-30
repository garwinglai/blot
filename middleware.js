const { NextResponse } = require("next/server");
const { updateSession } = require("./src/utils/supabase/middleware");

// Public routes that don't require authentication
const PUBLIC_ROUTES = [
  "/sign-in",
  "/sign-up",
  "/forgot-password",
  "/reset-password",
];

// Auth routes that authenticated users shouldn't access
const AUTH_ROUTES = ["/sign-in", "/sign-up", "/forgot-password"];

// Routes that require authentication (all other routes by default)
// You can specify specific protected routes here if needed
const PROTECTED_ROUTES = [
  "/dashboard",
  "/profile",
  "/settings",
  // Add more protected routes here
];

/**
 * Check if the route is public (doesn't require auth)
 */
function isPublicRoute(pathname) {
  return PUBLIC_ROUTES.includes(pathname);
}

/**
 * Check if the route is an auth page (sign-in, sign-up, etc.)
 */
function isAuthRoute(pathname) {
  return AUTH_ROUTES.includes(pathname);
}

/**
 * Check if the route requires authentication
 */
function requiresAuth(pathname) {
  // If you want ALL routes protected by default except public routes:
  // return !isPublicRoute(pathname);

  // Or if you want to specify protected routes explicitly:
  return PROTECTED_ROUTES.some((route) => pathname.startsWith(route));
}

async function middleware(request) {
  const pathname = request.nextUrl.pathname;

  // Update and validate session
  const { user, response } = await updateSession(request);

  console.log(`[Middleware] Path: ${pathname}, User: ${user ? user.email : "none"}`);

  // Redirect unauthenticated users trying to access protected routes
  if (!user && requiresAuth(pathname)) {
    console.log(`[Middleware] Redirecting unauthenticated user from ${pathname} to /sign-in`);
    const redirectUrl = new URL("/sign-in", request.url);
    // Save the original URL to redirect back after login
    redirectUrl.searchParams.set("redirect", pathname);
    return NextResponse.redirect(redirectUrl);
  }

  // Redirect authenticated users away from auth pages to home
  if (user && isAuthRoute(pathname)) {
    console.log(`[Middleware] Redirecting authenticated user (${user.email}) from ${pathname} to home`);
    // Check if there's a redirect parameter from the auth page
    const redirect = request.nextUrl.searchParams.get("redirect");
    const redirectUrl = new URL(redirect || "/", request.url);
    return NextResponse.redirect(redirectUrl);
  }

  // Optional: Redirect authenticated users from reset-password to home
  // (since they're already logged in, they shouldn't reset password)
  if (user && pathname === "/reset-password") {
    console.log(`[Middleware] Redirecting authenticated user from /reset-password to home`);
    return NextResponse.redirect(new URL("/", request.url));
  }

  return response;
}

const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - public files (images, etc.)
     */
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};

module.exports = { middleware, config };
