import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

/**
 * ⚠️ A confirmation link opened on another device has no lead cookie. The
 * account used to arrive empty, no brand kit, no survey and no tutorial, right
 * after the drawer promised they would be waiting. findLeadTokenByEmail is the
 * fallback, and these pin how narrow it is.
 */
const calls = [];
let result = { data: { token: "tok_1" }, error: null };
const chain = new Proxy({}, {
  get: (_, method) => {
    if (method === "maybeSingle") return async () => result;
    return (...args) => { calls.push([method, ...args]); return chain; };
  },
});
vi.mock("@/services/database/admin", () => ({ createAdminClient: () => ({ from: () => chain }) }));

const { findLeadTokenByEmail } = await import("../leadStore");

beforeEach(() => { calls.length = 0; result = { data: { token: "tok_1" }, error: null }; });

describe("findLeadTokenByEmail", () => {
  it("matches the normalised address, unclaimed, finished runs only, newest first", async () => {
    expect(await findLeadTokenByEmail("  Owner@Shop.com ")).toBe("tok_1");
    expect(calls).toContainEqual(["eq", "email", "owner@shop.com"]);
    expect(calls).toContainEqual(["is", "claimed_by", null]);
    expect(calls).toContainEqual(["in", "stage", ["done", "signup"]]);
    expect(calls).toContainEqual(["order", "created_at", { ascending: false }]);
    expect(calls.some(([m, col]) => m === "gte" && col === "created_at")).toBe(true);
  });

  it("returns null with no address, no row, or a failed query", async () => {
    expect(await findLeadTokenByEmail("")).toBeNull();
    result = { data: null, error: null };
    expect(await findLeadTokenByEmail("a@b.com")).toBeNull();
    result = { data: null, error: { message: "down" } };
    expect(await findLeadTokenByEmail("a@b.com")).toBeNull();
  });
});

describe("the callback's use of it", () => {
  const callback = readFileSync(join(process.cwd(), "src/app/auth/callback/route.js"), "utf8");

  it("only asks for a brand-new account, and the cookie still wins", () => {
    expect(callback).toMatch(/request\.cookies\.get\(LEAD_COOKIE\)\?\.value\s*\|\|\s*\(isNewUser \? await findLeadTokenByEmail\(user\.email\) : null\)/);
  });

  it("asks after the account is known to be new, before the claim", () => {
    expect(callback.indexOf("isNewUser = await grantSignupCredits")).toBeLessThan(callback.indexOf("findLeadTokenByEmail(user.email)"));
    expect(callback.indexOf("findLeadTokenByEmail(user.email)")).toBeLessThan(callback.indexOf("claimLeadForUser({ supabase, user, token: leadToken })"));
  });
});
