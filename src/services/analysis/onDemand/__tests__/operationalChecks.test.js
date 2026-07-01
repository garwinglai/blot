import { describe, it, expect } from "vitest";
import { runOperationalChecks } from "../operationalChecks";

const base = {
  last7Days: { impressions: 5000, clicks: 100, conversions: 5, funnel: { landing_page_views: 80, purchases: 5 } },
  lifetime: { impressions: 5000, clicks: 100, conversions: 5, funnel: {} },
  campaignDetail: { effectiveStatus: "ACTIVE", objective: "OUTCOME_SALES" },
};

function fresh(detail = {}, window = {}) {
  return {
    ...base,
    campaignDetail: { ...base.campaignDetail, ...detail },
    last7Days: { ...base.last7Days, ...window },
  };
}

describe("runOperationalChecks", () => {
  it("flags a Meta delivery issue as critical", () => {
    const { findings, signals } = runOperationalChecks(
      fresh({ hasIssues: true, issuesInfo: ["Ad rejected for policy."] }),
    );
    expect(signals).toContain("delivery_issue");
    expect(findings[0].severity).toBe("critical");
  });

  it("flags a rejected campaign as not delivering (critical)", () => {
    const { findings, signals } = runOperationalChecks(fresh({ effectiveStatus: "DISAPPROVED" }));
    expect(signals).toContain("not_delivering");
    expect(findings.find((f) => f.key === "not_delivering").severity).toBe("critical");
  });

  it("does not flag a normally paused/finished campaign", () => {
    const { signals } = runOperationalChecks(fresh({ effectiveStatus: "PAUSED" }));
    expect(signals).not.toContain("not_delivering");
  });

  it("flags an exhausted lifetime budget", () => {
    const { signals } = runOperationalChecks(fresh({ lifetimeBudget: 100000, budgetRemaining: 500 }));
    expect(signals).toContain("budget_exhausted");
  });

  it("flags a reached spending limit (cap) with the dollar amount", () => {
    const { findings, signals } = runOperationalChecks(fresh({ spendCap: 19100, spendCapReached: true }));
    expect(signals).toContain("spend_cap_reached");
    expect(findings.find((f) => f.key === "spend_cap_reached").detail).toContain("$191");
  });

  it("does not flag a spending limit that is not reached", () => {
    const { signals } = runOperationalChecks(fresh({ spendCap: 19100, spendCapReached: false }));
    expect(signals).not.toContain("spend_cap_reached");
  });

  it("flags an ad-account spending limit reached (account-wide block) with its own key", () => {
    const { signals, findings } = runOperationalChecks({
      ...base,
      accountStatus: { canDeliver: false, isSpendLimitReached: true, spendCap: 50000 },
    });
    expect(signals).toContain("account_spend_cap_reached");
    const f = findings.find((x) => x.key === "account_spend_cap_reached");
    expect(f.detail).toContain("$500");
    expect(f.severity).toBe("warning");
  });

  it("flags a disabled ad account as critical", () => {
    const { findings } = runOperationalChecks({
      ...base,
      accountStatus: { canDeliver: false, isSpendLimitReached: false, deliveryIssue: "Account disabled" },
    });
    expect(findings.find((f) => f.key === "account_blocked").severity).toBe("critical");
  });

  it("flags tracking suspect when clicks but zero conversions on a sales objective", () => {
    const { signals } = runOperationalChecks(
      fresh({ objective: "OUTCOME_SALES" }, { clicks: 120, conversions: 0, funnel: {} }),
    );
    expect(signals).toContain("tracking_suspect");
  });

  it("does not flag tracking suspect when conversions exist", () => {
    const { signals } = runOperationalChecks(
      fresh({ objective: "OUTCOME_SALES" }, { clicks: 120, conversions: 3, funnel: { purchases: 3 } }),
    );
    expect(signals).not.toContain("tracking_suspect");
  });

  it("does not flag tracking suspect on a non-conversion objective", () => {
    const { signals } = runOperationalChecks(
      fresh({ objective: "OUTCOME_TRAFFIC" }, { clicks: 120, conversions: 0, funnel: {} }),
    );
    expect(signals).not.toContain("tracking_suspect");
  });

  it("returns no findings for a clean, delivering campaign", () => {
    const { findings } = runOperationalChecks(fresh());
    expect(findings).toEqual([]);
  });
});
