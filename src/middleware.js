import { NextResponse } from "next/server";

export function middleware(request) {
  const { pathname } = request.nextUrl;

  // Allow only the landing page, waitlist API, and static assets
  if (
    pathname === "/" ||
    pathname.startsWith("/api/waitlist") ||
    pathname.startsWith("/_next") ||
    pathname.startsWith("/logo") ||
    pathname.startsWith("/images") ||
    pathname.includes(".")
  ) {
    return NextResponse.next();
  }

  // Allow platform routes in development
  if (process.env.NODE_ENV === "development") {
    if (
      pathname.startsWith("/home") ||
      pathname.startsWith("/settings") ||
      pathname.startsWith("/brand") ||
      pathname.startsWith("/ads") ||
      pathname.startsWith("/emails") ||
      pathname.startsWith("/onboarding")
    ) {
      return NextResponse.next();
    }
  }

  // Redirect everything else to landing page
  return NextResponse.redirect(new URL("/", request.url));
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
