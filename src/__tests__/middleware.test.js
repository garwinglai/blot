import { describe, it, expect, beforeEach, vi } from "vitest";
import { NextRequest } from "next/server";

// The Supabase client stands in for the real one so the tests can say who is
// signed in, and can simulate the token rotation that getUser() performs.
const state = vi.hoisted(() => ({ user: null, refreshedCookies: [], authFailure: null }));

vi.mock("@supabase/ssr", () => ({
  createServerClient: (_url, _key, options) => ({
    auth: {
      getUser: async () => {
        // This is what a real refresh does: write the rotated tokens onto the
        // response the caller handed over.
        options.cookies.setAll(state.refreshedCookies);
        // An unreachable auth service. auth-js reports it as a null user plus
        // an AuthRetryableFetchError with status 0 — the same null user a real
        // sign-out produces, which is exactly why it needs telling apart.
        if (state.authFailure === "throw") throw new Error("fetch failed");
        if (state.authFailure) {
          const error = new Error("fetch failed");
          error.name = "AuthRetryableFetchError";
          error.status = 0;
          return { data: { user: null }, error };
        }
        return { data: { user: state.user } };
      },
    },
  }),
}));

const { middleware } = await import("../middleware");
const { BOTID_PROXY_PREFIX } = await import("../lib/utils/botIdProxy");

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
  state.authFailure = null;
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

/**
 * ⚠️ AN OUTAGE IS NOT A SIGN-OUT. Both arrive as a null user, and middleware
 * used to say "You were signed out" for either — pointing someone at a password
 * problem they do not have while their session cookie sat there, valid.
 */
describe("middleware — the auth service is unreachable", () => {
  it("still refuses the guarded page, but says the service was unreachable", async () => {
    state.authFailure = "error";
    const res = await middleware(request("/brand"));
    expect(locationOf(res)).toBe("/?next=%2Fbrand&error=auth_unreachable");
  });

  it("does not blame a sign-out the user did not do", async () => {
    state.authFailure = "error";
    const res = await middleware(request("/brand"));
    expect(locationOf(res)).not.toContain("session_expired");
  });

  // The matcher covers every path, so an uncaught throw here is a 500 on the
  // whole app — including the sign-in page someone would use to recover.
  it("survives a throw rather than 500ing every page in the app", async () => {
    state.authFailure = "throw";
    const res = await middleware(request("/brand"));
    expect(locationOf(res)).toBe("/?next=%2Fbrand&error=auth_unreachable");
  });

  it("leaves the landing page reachable so there is somewhere to recover", async () => {
    state.authFailure = "error";
    const res = await middleware(request("/"));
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

/**
 * ⚠️ THE FAILURE THESE PREVENT IS INVISIBLE IN DEVELOPMENT AND SILENT IN
 * PRODUCTION. The catch-all at the end of middleware used to 307 BotID's
 * verification endpoints to the landing page, so the challenge never completed
 * and `checkBotId()` answered `isBot: true` for real people — a 403 on
 * `/api/onboarding/lead` that stopped every new visitor at step one. Local dev
 * always reports `isBot: false`, so nothing about it shows up until it ships.
 */
describe("middleware — BotID's challenge path", () => {
  // The regression. These carry no dot, so the static-asset hatch never saw
  // them and they fell all the way through to the catch-all redirect.
  it("lets the dotless verification endpoints through instead of redirecting them", async () => {
    for (const path of [BOTID_PROXY_PREFIX, `${BOTID_PROXY_PREFIX}/fp`, `${BOTID_PROXY_PREFIX}/xhr`]) {
      expect((await middleware(request(path))).headers.get("location")).toBeNull();
    }
  });

  // These two always worked, but only because their names end in `.js`.
  // Tightening the static-asset hatch must not take BotID down with it.
  it("lets the script fetches through on their own merit, not on the dot in their name", async () => {
    for (const path of [`${BOTID_PROXY_PREFIX}/a-4-a/c.js`, `${BOTID_PROXY_PREFIX}/p.js`]) {
      expect((await middleware(request(path))).headers.get("location")).toBeNull();
    }
  });

  /**
   * The exemption is a prefix match on a path-segment boundary, not a
   * `startsWith`, so it cannot be widened by appending to the last segment.
   *
   * ⚠️ THIS ASSERTS THE FUNCTION, NOT THE DEPLOYED BEHAVIOUR. `config.matcher`
   * excludes the prefix by its first UUID alone, so in production a near-miss
   * like this never reaches middleware at all and answers 404 rather than this
   * redirect. Nothing is exposed by that — no route exists under the prefix
   * except BotID's own rewrites, and the app's only catch-all lives under
   * /home, which a path starting with a UUID can never reach — but the two
   * layers do disagree here on purpose, and the matcher is the wider one.
   */
  it("does not exempt a path that merely starts with the same characters", async () => {
    const res = await middleware(request(`${BOTID_PROXY_PREFIX}-decoy/fp`));
    expect(locationOf(res)).toBe("/");
  });
});
