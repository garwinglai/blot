import { describe, it, expect } from "vitest";
import { referralHoldOutcome, REFERRAL_HOLD_DAYS } from "../creditConfig";

const DAY = 86400000;
const NOW = new Date("2026-09-01T00:00:00.000Z").getTime();
const paidDaysAgo = (d, status = "paid") => ({ status, created_at: new Date(NOW - d * DAY).toISOString() });

describe("referralHoldOutcome", () => {
  it("holds a payment that is still inside the window", () => {
    expect(referralHoldOutcome(paidDaysAgo(1), NOW)).toBe("hold");
    expect(referralHoldOutcome(paidDaysAgo(REFERRAL_HOLD_DAYS - 1), NOW)).toBe("hold");
  });

  it("releases on the boundary day, not the day after", () => {
    expect(referralHoldOutcome(paidDaysAgo(REFERRAL_HOLD_DAYS), NOW)).toBe("release");
    expect(referralHoldOutcome(paidDaysAgo(REFERRAL_HOLD_DAYS + 1), NOW)).toBe("release");
  });

  // The hold exists for exactly this case: a refund inside the window means the
  // referrer is never paid, rather than paid and then clawed back.
  it("voids a refunded payment however long ago it was", () => {
    expect(referralHoldOutcome(paidDaysAgo(1, "refunded"), NOW)).toBe("void");
    expect(referralHoldOutcome(paidDaysAgo(400, "refunded"), NOW)).toBe("void");
  });

  it("voids a PARTIAL refund too — we pay on an invoice that stood", () => {
    expect(referralHoldOutcome(paidDaysAgo(90, "partially_refunded"), NOW)).toBe("void");
  });

  it("voids anything that is not an outright paid status", () => {
    expect(referralHoldOutcome(paidDaysAgo(90, "pending"), NOW)).toBe("void");
    expect(referralHoldOutcome(paidDaysAgo(90, "failed"), NOW)).toBe("void");
  });

  it("never pays on a missing or unparseable payment", () => {
    expect(referralHoldOutcome(null, NOW)).toBe("unknown");
    expect(referralHoldOutcome({}, NOW)).toBe("unknown");
    expect(referralHoldOutcome({ status: "paid" }, NOW)).toBe("unknown");
    expect(referralHoldOutcome({ status: "paid", created_at: "not a date" }, NOW)).toBe("unknown");
  });

  it("holds a payment dated in the future rather than releasing it", () => {
    expect(referralHoldOutcome(paidDaysAgo(-5), NOW)).toBe("hold");
  });
});
