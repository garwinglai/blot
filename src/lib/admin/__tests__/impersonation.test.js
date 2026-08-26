import { describe, it, expect } from "vitest";
import {
  STASH_COOKIE,
  FLAG_COOKIE,
  encodeCookie,
  decodeCookie,
  readVisit,
  cookieOptions,
} from "../impersonation";

const jar = (entries) => ({
  get: (name) => (name in entries ? { name, value: entries[name] } : undefined),
});

describe("encodeCookie / decodeCookie", () => {
  it("round-trips an object", () => {
    const value = { email: "a@b.co", userId: "u1", exp: 1770000000000 };
    expect(decodeCookie(encodeCookie(value))).toEqual(value);
  });

  it("survives non-ASCII, which btoa alone would not", () => {
    expect(decodeCookie(encodeCookie({ email: "josé@blöt.co" })).email).toBe("josé@blöt.co");
  });

  it("emits nothing a cookie header would mangle", () => {
    expect(encodeCookie({ a: "?".repeat(40) })).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it("returns null rather than throwing on junk", () => {
    for (const bad of [undefined, "", "not-base64!!", encodeCookie("a string"), "eyJ"]) {
      expect(decodeCookie(bad)).toBeNull();
    }
  });
});

describe("readVisit", () => {
  it("is null when no visit is open", () => {
    expect(readVisit(jar({}))).toBeNull();
  });

  it("ignores a flag cookie with no email in it", () => {
    expect(readVisit(jar({ [FLAG_COOKIE]: encodeCookie({ exp: Date.now() + 1000 }) }))).toBeNull();
  });

  it("reports a live visit", () => {
    const visit = readVisit(
      jar({ [FLAG_COOKIE]: encodeCookie({ email: "a@b.co", exp: Date.now() + 60_000 }) })
    );
    expect(visit).toMatchObject({ email: "a@b.co", expired: false });
  });

  // A lapsed visit still holds the user's session, so it must read as expired
  // rather than as absent — absent would mean "nothing to unwind".
  it("reports a lapsed visit as expired, not as absent", () => {
    const visit = readVisit(
      jar({ [FLAG_COOKIE]: encodeCookie({ email: "a@b.co", exp: Date.now() - 1 }) })
    );
    expect(visit.expired).toBe(true);
  });

  it("treats a missing expiry as expired", () => {
    expect(readVisit(jar({ [FLAG_COOKIE]: encodeCookie({ email: "a@b.co" }) })).expired).toBe(true);
  });
});

describe("cookieOptions", () => {
  it("keeps the stash unreadable from page scripts and the flag readable", () => {
    expect(cookieOptions(true).httpOnly).toBe(true);
    expect(cookieOptions(false).httpOnly).toBe(false);
  });

  it("expires on its own, so a closed tab cannot leave a visit open forever", () => {
    expect(cookieOptions(true).maxAge).toBeGreaterThan(0);
  });

  it("names two different cookies", () => {
    expect(STASH_COOKIE).not.toBe(FLAG_COOKIE);
  });
});
