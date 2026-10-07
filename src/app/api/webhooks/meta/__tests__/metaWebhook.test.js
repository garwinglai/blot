import { describe, it, expect, vi } from "vitest";
import crypto from "crypto";
import { _testExports } from "../route";

// The old per-field handlers (ad_review_feedback, account_status, spend_cap, and the direct
// with_issues path) were deleted 2026-10-07: three listened for fields Meta never sends. Event
// handling is tested in services/alerts/webhook/__tests__/handleAdObjectChange.test.js.
const { verifySignature } = _testExports;

const TEST_SECRET = "test_secret_abc123";

function sign(body, secret = TEST_SECRET) {
  return "sha256=" + crypto.createHmac("sha256", secret).update(body).digest("hex");
}

// ── Signature verification ──

describe("verifySignature", () => {
  it("returns true for valid signature", () => {
    const body = '{"test":"data"}';
    expect(verifySignature(body, sign(body), TEST_SECRET)).toBe(true);
  });

  it("returns false for tampered body", () => {
    const sig = sign('{"test":"data"}');
    expect(verifySignature('{"test":"tampered"}', sig, TEST_SECRET)).toBe(false);
  });

  it("returns false for wrong secret", () => {
    const body = '{"test":"data"}';
    expect(verifySignature(body, sign(body, "wrong"), TEST_SECRET)).toBe(false);
  });

  it("returns false when signature is null", () => {
    expect(verifySignature("body", null, TEST_SECRET)).toBe(false);
  });

  it("returns false when secret is null", () => {
    expect(verifySignature("body", "sha256=abc", null)).toBe(false);
  });

  it("returns false for malformed signature (length mismatch)", () => {
    expect(verifySignature("body", "sha256=short", TEST_SECRET)).toBe(false);
  });
});
