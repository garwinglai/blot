/**
 * A page pass is the only thing standing between the preview route and being a scraping proxy for
 * any logged-in user. Everywhere else that job is done by a row the owner owns; in chat there is
 * no such row in time, so the signature IS the ownership check. These pin the four ways it must
 * refuse: forged, tampered, someone else's, and stale.
 */
import { describe, it, expect, vi, afterEach } from "vitest";

process.env.PAGE_PASS_SECRET = "test-signing-secret";

const { signPagePass, verifyPagePass } = await import("../pagePass");

const URL_A = "https://shop.com/products/glow-serum?variant=2";

afterEach(() => {
  vi.useRealTimers();
  process.env.PAGE_PASS_SECRET = "test-signing-secret";
});

describe("a pass Blot issued", () => {
  it("round-trips the exact url for the owner it was signed for", () => {
    expect(verifyPagePass(signPagePass(URL_A, "user-1"), "user-1")).toBe(URL_A);
  });

  it("is not signed at all without a url or an owner", () => {
    expect(signPagePass(null, "user-1")).toBeNull();
    expect(signPagePass(URL_A, null)).toBeNull();
  });
});

describe("what it refuses", () => {
  it("refuses a pass issued to a different owner", () => {
    expect(verifyPagePass(signPagePass(URL_A, "user-1"), "user-2")).toBeNull();
  });

  // The attack this closes: take a real pass, swap in any URL you like, keep the signature.
  it("refuses a payload edited after signing", () => {
    const pass = signPagePass(URL_A, "user-1");
    const [data, sig] = pass.split(".");
    const tampered = JSON.parse(Buffer.from(data, "base64url").toString());
    tampered.u = "http://169.254.169.254/latest/meta-data";
    const forged = `${Buffer.from(JSON.stringify(tampered)).toString("base64url")}.${sig}`;
    expect(verifyPagePass(forged, "user-1")).toBeNull();
  });

  it("refuses junk, empties and a missing signature", () => {
    for (const bad of [null, "", "not-a-pass", "abc.def", `${Buffer.from("{}").toString("base64url")}.`]) {
      expect(verifyPagePass(bad, "user-1")).toBeNull();
    }
  });

  it("refuses a pass signed with a different secret", () => {
    const pass = signPagePass(URL_A, "user-1");
    process.env.PAGE_PASS_SECRET = "someone-elses-secret";
    expect(verifyPagePass(pass, "user-1")).toBeNull();
  });

  it("expires, so a pass isn't a durable capability", () => {
    vi.useFakeTimers();
    const pass = signPagePass(URL_A, "user-1");
    vi.advanceTimersByTime(29 * 60 * 1000);
    expect(verifyPagePass(pass, "user-1")).toBe(URL_A);
    vi.advanceTimersByTime(2 * 60 * 1000);
    expect(verifyPagePass(pass, "user-1")).toBeNull();
  });
});
