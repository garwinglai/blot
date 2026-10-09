import { describe, it, expect } from "vitest";
import { SPEED_ONLY, isSpeedOnly, wasPageRead } from "../leadAuditShape";

/**
 * ⚠️ The finish card picks "Nothing on your page needs fixing right now" off
 * wasPageRead. It used to ask `!isSpeedOnly`, which is true with no audit at
 * all, so every visitor heard it while the landing page switch was off.
 */
describe("wasPageRead", () => {
  it("is false with no audit, which is every lead while page reads are off", () => {
    expect(wasPageRead(null)).toBe(false);
    expect(wasPageRead(undefined)).toBe(false);
    expect(isSpeedOnly(null)).toBe(false); // the trap: no audit is not speed-only either
  });

  it("is false for a load-time measurement and for a failed read", () => {
    expect(wasPageRead({ status: SPEED_ONLY })).toBe(false);
    expect(wasPageRead({ status: "failed" })).toBe(false);
  });

  it("is true for a real read", () => {
    expect(wasPageRead({ status: "ok", findings: [] })).toBe(true);
  });
});
