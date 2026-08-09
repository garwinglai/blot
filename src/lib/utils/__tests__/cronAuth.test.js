import { describe, it, expect, afterEach, vi } from "vitest";
import { isAuthorizedCron } from "../cronAuth";

const req = (authorization) => ({
  headers: { get: (k) => (k === "authorization" ? authorization : null) },
});

const original = process.env.CRON_SECRET;
afterEach(() => {
  process.env.CRON_SECRET = original;
  vi.restoreAllMocks();
});

describe("isAuthorizedCron", () => {
  it("admits the configured secret", () => {
    process.env.CRON_SECRET = "s3cret";
    expect(isAuthorizedCron(req("Bearer s3cret"))).toBe(true);
  });

  it("rejects a wrong or missing header", () => {
    process.env.CRON_SECRET = "s3cret";
    expect(isAuthorizedCron(req("Bearer nope"))).toBe(false);
    expect(isAuthorizedCron(req(null))).toBe(false);
    expect(isAuthorizedCron(req("s3cret"))).toBe(false);
  });

  // The whole reason this helper exists. With CRON_SECRET unset, the old
  // inline check compared against the string "Bearer undefined" — so this
  // exact header would have run the credit-granting cron.
  it("fails closed when CRON_SECRET is unset", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    delete process.env.CRON_SECRET;
    expect(isAuthorizedCron(req("Bearer undefined"))).toBe(false);
    expect(isAuthorizedCron(req(undefined))).toBe(false);
    expect(isAuthorizedCron(req("Bearer "))).toBe(false);
  });

  it("fails closed when CRON_SECRET is empty", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    process.env.CRON_SECRET = "";
    expect(isAuthorizedCron(req("Bearer "))).toBe(false);
  });
});
