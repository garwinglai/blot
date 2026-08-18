import { describe, it, expect, vi } from "vitest";
import { createSessionAwareFetch, makeIsOwnApiCall } from "../sessionAwareFetch";

const ORIGIN = "https://www.blot.dev";

function setup({ status = 401, user = null, deliberate = false } = {}) {
  const response = { status };
  const onExpired = vi.fn();
  const getUser = vi.fn(async () => user);
  const originalFetch = vi.fn(async () => response);
  const fetch = createSessionAwareFetch({
    originalFetch,
    isOwnApiCall: makeIsOwnApiCall(ORIGIN),
    getUser,
    isDeliberate: () => deliberate,
    onExpired,
  });
  return { fetch, response, onExpired, getUser, originalFetch };
}

describe("createSessionAwareFetch", () => {
  it("bounces to sign-in when our API 401s and Supabase agrees the session is gone", async () => {
    const { fetch, onExpired } = setup();
    await fetch("/api/assets/save-generated", { method: "POST" });
    expect(onExpired).toHaveBeenCalledTimes(1);
  });

  it("returns the response untouched so the caller can still read its body", async () => {
    const { fetch, response } = setup();
    expect(await fetch("/api/assets/save-generated")).toBe(response);
  });

  it("leaves a 401 alone when the session is alive — a lapsed Meta token is not a sign-out", async () => {
    const { fetch, onExpired } = setup({ user: { id: "u1" } });
    await fetch("/api/meta/campaigns");
    expect(onExpired).not.toHaveBeenCalled();
  });

  it("stays put when Supabase can't be reached, so a blip never signs anyone out", async () => {
    const onExpired = vi.fn();
    const fetch = createSessionAwareFetch({
      originalFetch: async () => ({ status: 401 }),
      isOwnApiCall: makeIsOwnApiCall(ORIGIN),
      getUser: async () => { throw new Error("offline"); },
      isDeliberate: () => false,
      onExpired,
    });
    await fetch("/api/assets/save-generated");
    expect(onExpired).not.toHaveBeenCalled();
  });

  it("keeps out of a sign-out already in flight", async () => {
    const { fetch, onExpired, getUser } = setup({ deliberate: true });
    await fetch("/api/assets/save-generated");
    expect(getUser).not.toHaveBeenCalled();
    expect(onExpired).not.toHaveBeenCalled();
  });

  it("asks Supabase once when a dead session 401s several requests at once", async () => {
    const { fetch, getUser, onExpired } = setup();
    await Promise.all([
      fetch("/api/assets/save-generated"),
      fetch("/api/assets"),
      fetch("/api/conversations"),
    ]);
    expect(getUser).toHaveBeenCalledTimes(1);
    expect(onExpired).toHaveBeenCalledTimes(1);
  });

  it("ignores non-401 responses", async () => {
    const { fetch, getUser } = setup({ status: 500 });
    await fetch("/api/assets/save-generated");
    expect(getUser).not.toHaveBeenCalled();
  });
});

describe("makeIsOwnApiCall", () => {
  const isOwn = makeIsOwnApiCall(ORIGIN);

  it("claims our own API routes, by relative and absolute URL and by Request", () => {
    expect(isOwn("/api/assets/save-generated")).toBe(true);
    expect(isOwn(`${ORIGIN}/api/assets`)).toBe(true);
    expect(isOwn(new URL(`${ORIGIN}/api/assets`))).toBe(true);
    expect(isOwn({ url: `${ORIGIN}/api/assets` })).toBe(true);
  });

  it("disclaims third parties — including Supabase auth, which is what stops the check recursing", () => {
    expect(isOwn("https://jiklkgvobzaaeinivwhm.supabase.co/auth/v1/user")).toBe(false);
    expect(isOwn("https://graph.facebook.com/v21.0/me")).toBe(false);
  });

  it("disclaims our own non-API pages and unusable inputs", () => {
    expect(isOwn("/home")).toBe(false);
    expect(isOwn(undefined)).toBe(false);
  });
});
