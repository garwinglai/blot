import { describe, it, expect } from "vitest";
import { NextResponse } from "next/server";
import { withSessionCookies } from "../sessionCookies";

describe("withSessionCookies", () => {
  // The bug this closes: middleware refreshes the session onto one response and
  // then answers with a redirect built fresh, so the rotated tokens never reach
  // the browser and the next request carries a refresh token the server already
  // retired.
  it("moves refreshed auth cookies onto the response actually returned", () => {
    const refreshed = NextResponse.next();
    refreshed.cookies.set("sb-project-auth-token", "new-token", { path: "/" });

    const redirect = withSessionCookies(
      refreshed,
      NextResponse.redirect("https://blot.dev/home")
    );

    expect(redirect.cookies.get("sb-project-auth-token")?.value).toBe("new-token");
  });

  it("keeps the cookie options that came with them", () => {
    const refreshed = NextResponse.next();
    refreshed.cookies.set("sb-project-auth-token", "new-token", {
      path: "/",
      maxAge: 400 * 24 * 60 * 60,
      sameSite: "lax",
    });

    const redirect = withSessionCookies(
      refreshed,
      NextResponse.redirect("https://blot.dev/home")
    );

    const cookie = redirect.cookies.get("sb-project-auth-token");
    expect(cookie.maxAge).toBe(400 * 24 * 60 * 60);
    expect(cookie.sameSite).toBe("lax");
    expect(cookie.path).toBe("/");
  });

  it("carries every cookie, since a session can be split across chunks", () => {
    const refreshed = NextResponse.next();
    refreshed.cookies.set("sb-project-auth-token.0", "first-half");
    refreshed.cookies.set("sb-project-auth-token.1", "second-half");

    const redirect = withSessionCookies(refreshed, NextResponse.redirect("https://blot.dev/"));

    expect(redirect.cookies.get("sb-project-auth-token.0")?.value).toBe("first-half");
    expect(redirect.cookies.get("sb-project-auth-token.1")?.value).toBe("second-half");
  });

  it("leaves the response alone when nothing was refreshed", () => {
    const redirect = withSessionCookies(
      NextResponse.next(),
      NextResponse.redirect("https://blot.dev/")
    );

    expect(redirect.cookies.getAll()).toHaveLength(0);
  });
});
