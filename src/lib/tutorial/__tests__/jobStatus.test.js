import { describe, it, expect } from "vitest";
import { isPageAuditFresh } from "../jobStatus";

/**
 * Reproduced from a live replay: the tutorial started at 18:36, the owner ran
 * the landing page step, and the audit it started did not land until 18:38 —
 * but four audits from that morning were already on the account.
 */
const MORNING = "2026-09-08T07:51:22.439Z";
const STEP_RAN = "2026-09-08T18:36:37.000Z";
const NEW_AUDIT = "2026-09-08T18:38:01.170Z";

describe("isPageAuditFresh", () => {
  it("is not fresh while only the older audits exist — the job is still running", () => {
    expect(
      isPageAuditFresh(STEP_RAN, { hasFullAudit: true, latestAuditAt: MORNING })
    ).toBe(false);
  });

  it("is fresh once the audit this step started lands", () => {
    expect(
      isPageAuditFresh(STEP_RAN, { hasFullAudit: true, latestAuditAt: NEW_AUDIT })
    ).toBe(true);
  });

  it("is not fresh on an account that has never had a read", () => {
    expect(isPageAuditFresh(STEP_RAN, { hasFullAudit: false, latestAuditAt: null })).toBe(false);
  });

  it("falls back to existence for a step nobody has started", () => {
    expect(
      isPageAuditFresh(undefined, { hasFullAudit: true, latestAuditAt: MORNING })
    ).toBe(true);
  });

  it("falls back to existence for an account stamped before this shipped", () => {
    // `done.page_scan` was a literal `true` until the route started writing times.
    expect(isPageAuditFresh(true, { hasFullAudit: true, latestAuditAt: MORNING })).toBe(true);
  });

  it("stays running rather than guessing when the audit has no timestamp", () => {
    expect(isPageAuditFresh(STEP_RAN, { hasFullAudit: true, latestAuditAt: null })).toBe(false);
  });
});
