import { describe, it, expect, beforeEach, vi } from "vitest";
import { NextRequest } from "next/server";

// The Supabase client stands in for the real one so the tests can say who is
// signed in, and can simulate the token rotation that getUser() performs.
const state = vi.hoisted(() => ({ user: null, refreshedCookies: [] }));

vi.mock("@supabase/ssr", () => ({
  createServerClient: (_url, _key, options) => ({
    auth: {
      getUser: async () => {
        // This is what a real refresh does: write the rotated tokens onto the
        // response the caller handed over.
        options.cookies.setAll(state.refreshedCookies);
        return { data: { user: state.user } };
      },
    },
  }),
}));

const { middleware } = await import("../middleware");

const CONFIRMED = { email: "user@example.com", email_confirmed_at: "2026-01-01T00:00:00Z" };
const UNCONFIRMED = { email: "user@example.com", email_confirmed_at: null };

const request = (path) => new NextRequest(new URL(path, "https://blot.dev"));
const locationOf = (res) => {
  const location = res.headers.get("location");
  return location ? new URL(location).pathname + new URL(location).search : null;
};

beforeEach(() => {
  state.user = null;
  state.refreshedCookies = [];
});

describe("middleware — returning users", () => {
  it("drops a signed-in user straight into the platform", async () => {
    state.user = CONFIRMED;
    const res = await middleware(request("/"));
    expect(locationOf(res)).toBe("/home");
  });

  it("leaves the landing page alone for a signed-out visitor", async () => {
    const res = await middleware(request("/"));
    expect(res.headers.get("location")).toBeNull();
  });

  // The whole point of the cookie carry-over: the day-later visit refreshes an
  // expired access token, and this redirect is the response that has to deliver
  // the new one. Without it the browser keeps a token the server already retired.
  it("delivers the refreshed session through the redirect", async () => {
    state.user = CONFIRMED;
    state.refreshedCookies = [
      { name: "sb-project-auth-token", value: "rotated", options: { path: "/" } },
    ];

    const res = await middleware(request("/"));

    expect(res.cookies.get("sb-project-auth-token")?.value).toBe("rotated");
  });

  it("delivers the refreshed session when bouncing a signed-out visitor too", async () => {
    state.refreshedCookies = [
      { name: "sb-project-auth-token", value: "cleared", options: { path: "/" } },
    ];

    const res = await middleware(request("/ads/123"));

    expect(res.cookies.get("sb-project-auth-token")?.value).toBe("cleared");
  });
});

describe("middleware — where the user was headed", () => {
  it("remembers the page a signed-out visitor asked for", async () => {
    const res = await middleware(request("/ads/campaign/123"));
    expect(locationOf(res)).toBe("/?next=%2Fads%2Fcampaign%2F123");
  });

  it("keeps the bounce clean when the destination is just /home", async () => {
    const res = await middleware(request("/home"));
    expect(locationOf(res)).toBe("/");
  });

  it("returns a signed-in user to the page they were bounced from", async () => {
    state.user = CONFIRMED;
    const res = await middleware(request("/?next=%2Fads%2Fcampaign%2F123"));
    expect(locationOf(res)).toBe("/ads/campaign/123");
  });

  it("refuses a next that points off-site", async () => {
    state.user = CONFIRMED;
    const res = await middleware(request("/?next=https%3A%2F%2Fevil.com"));
    expect(locationOf(res)).toBe("/home");
  });

  it("refuses a next that points back at the landing page", async () => {
    state.user = CONFIRMED;
    expect(locationOf(await middleware(request("/?next=%2F")))).toBe("/home");
    expect(locationOf(await middleware(request("/?next=%2F%3Fnext%3D%2F")))).toBe("/home");
  });

  it("refuses a protocol-relative next", async () => {
    state.user = CONFIRMED;
    const res = await middleware(request("/?next=%2F%2Fevil.com"));
    expect(locationOf(res)).toBe("/home");
  });
});

describe("middleware — unconfirmed email", () => {
  it("says why it turned the user away, and where they were going", async () => {
    state.user = UNCONFIRMED;
    const res = await middleware(request("/brand"));
    expect(locationOf(res)).toBe("/?next=%2Fbrand&error=email_not_confirmed");
  });

  it("lets that user see the landing page so they can read the error", async () => {
    state.user = UNCONFIRMED;
    const res = await middleware(request("/?error=email_not_confirmed"));
    expect(res.headers.get("location")).toBeNull();
  });
});

describe("middleware — pass-through", () => {
  it("lets a confirmed user through to a platform page", async () => {
    state.user = CONFIRMED;
    const res = await middleware(request("/ads/campaign/123"));
    expect(res.headers.get("location")).toBeNull();
  });

  it("never runs auth for API routes, which gate themselves", async () => {
    const res = await middleware(request("/api/chat/stream"));
    expect(res.headers.get("location")).toBeNull();
  });

  it("leaves public pages public", async () => {
    for (const path of ["/privacy", "/terms", "/blog/post"]) {
      expect((await middleware(request(path))).headers.get("location")).toBeNull();
    }
  });
});
