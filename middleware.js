const { NextResponse } = require("next/server");
const { updateSession } = require("./src/utils/supabase/middleware");

const public_routes = ["/sign-in", "/sign-up"]; // for non-authenticated users

function isPublicRoute(request) {
  return public_routes.includes(request.nextUrl.pathname);
}

async function middleware(request) {
  // update user session if he is authenticated

  const { user, response } = await updateSession(request);

  // if route is not public redirect to /sign-in page
  if (!isPublicRoute(request) && !user) {
    const redirectUrl = new URL("/sign-in", request.url);
    return NextResponse.redirect(redirectUrl.toString());
  }
  if (user) {
    const path = request.nextUrl.pathname;
    if (public_routes.includes(path)) {
      return NextResponse.redirect(new URL("/", request.url));
    }
  }
  return response;
}

const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};

module.exports = { middleware, config };
