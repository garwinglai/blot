import { describe, it, expect } from "vitest";
import { guardVisit } from "../visitGuard";
import { STASH_COOKIE, FLAG_COOKIE, encodeCookie } from "../impersonation";

const LIVE = { email: "user@shop.co", userId: "u1", exp: Date.now() + 60_000 };
const LAPSED = { ...LIVE, exp: Date.now() - 1 };

function request({ path = "/home", method = "GET", stash = true, visit = LIVE } = {}) {
  const entries = {};
  if (stash) entries[STASH_COOKIE] = "stashed-admin-session";
  if (visit) entries[FLAG_COOKIE] = encodeCookie(visit);
  return {
    method,
    url: `https://blot.dev${path}`,
    nextUrl: { pathname: path },
    cookies: { get: (name) => (name in entries ? { name, value: entries[name] } : undefined) },
  };
}

const location = (res) => new URL(res.headers.get("location")).pathname + new URL(res.headers.get("location")).search;

describe("guardVisit — nobody is visiting", () => {
  // The overwhelmingly common case: this runs on every request in the app and
  // must be invisible to every real user.
  it("lets a normal request through untouched", () => {
    expect(guardVisit(request({ stash: false, visit: null }))).toBeNull();
  });

  it("lets a normal user POST", () => {
    expect(
      guardVisit(request({ path: "/api/chat/stream", method: "POST", stash: false, visit: null }))
    ).toBeNull();
  });

  // The stash is httpOnly and the flag is not, so a page script can drop the
  // flag but never the stash. Read-only has to key on the one it cannot drop.
  it("still guards when only the readable flag cookie is gone", async () => {
    const res = guardVisit(request({ path: "/api/chat/stream", method: "POST", visit: null }));
    expect(res.status).toBe(403);
  });
});

describe("guardVisit — a visit is open", () => {
  it("allows reads", () => {
    for (const path of ["/home", "/ads/1", "/api/campaigns"]) {
      expect(guardVisit(request({ path }))).toBeNull();
    }
  });

  it("blocks every write, including the ones that spend money", async () => {
    for (const path of ["/api/chat/stream", "/api/meta/push", "/api/billing/checkout"]) {
      for (const method of ["POST", "PATCH", "PUT", "DELETE"]) {
        const res = guardVisit(request({ path, method }));
        expect(res.status, `${method} ${path}`).toBe(403);
        expect(await res.json()).toEqual({
          error: "Read-only admin view. Exit this account to make changes.",
        });
      }
    }
  });

  // Every mutation in this app is an API call, and middleware waves /api/
  // through before authenticating anything. Guarding after that hatch would
  // guard nothing, so this is the test that the ordering never regresses.
  it("blocks a write to an API route it has never heard of", () => {
    expect(guardVisit(request({ path: "/api/some/future/route", method: "POST" })).status).toBe(403);
  });

  it("never blocks the way out", () => {
    expect(guardVisit(request({ path: "/api/admin/impersonate/stop" }))).toBeNull();
    expect(
      guardVisit(request({ path: "/api/admin/impersonate", method: "POST" }))
    ).toBeNull();
  });

  it("hands the session back before letting anyone into /admin", () => {
    const res = guardVisit(request({ path: "/admin/users" }));
    expect(res.status).toBe(307);
    expect(location(res)).toBe("/api/admin/impersonate/stop?next=%2Fadmin%2Fusers");
  });

  it("does not mistake /administrator for /admin", () => {
    expect(guardVisit(request({ path: "/administrator" }))).toBeNull();
  });
});

describe("guardVisit — the visit has lapsed", () => {
  it("unwinds a page request instead of serving it", () => {
    const res = guardVisit(request({ path: "/home", visit: LAPSED }));
    expect(res.status).toBe(307);
    expect(location(res)).toBe("/api/admin/impersonate/stop?next=%2Fadmin%2Fusers");
  });

  it("refuses API calls rather than redirecting an XHR", async () => {
    const res = guardVisit(request({ path: "/api/campaigns", visit: LAPSED }));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe("Admin view expired.");
  });

  it("still lets the exit route run", () => {
    expect(guardVisit(request({ path: "/api/admin/impersonate/stop", visit: LAPSED }))).toBeNull();
  });
});
