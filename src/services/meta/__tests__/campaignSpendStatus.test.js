import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * ⚠️ THE SINGLE-CAMPAIGN READ MUST CARRY isSpending, and for a long time it did
 * not. getCampaign called transformCampaign with two arguments, so the extras
 * fell to their `|| false` defaults on every detail-page load — and the campaign
 * page derives its status pill from exactly that flag. The result was a page
 * that could not display "Live on Meta" at all: every ACTIVE campaign, spending
 * or not, read "Idle on Meta", while the campaigns LIST (which passes extras)
 * said "Live" about the very same campaign.
 *
 * Nothing about that was visible as an error. It needs a test that reads the
 * flag off the returned object, because "the argument is missing" is invisible
 * at every layer above it.
 */

const requestMock = vi.fn();

vi.mock("@/services/integrations/meta", () => ({
  createMetaClient: () => ({ request: requestMock }),
}));

import { getCampaign, getCampaignSpendStatus } from "../campaigns/read";

// Route each request by endpoint shape: the node itself, or its insights edge.
function mockCampaign({ insightsRows, insightsThrows = false }) {
  requestMock.mockReset();
  requestMock.mockImplementation(async (endpoint, opts) => {
    if (endpoint.endsWith("/insights")) {
      // Only the lean spend probe (fields=spend) is the one under test here.
      // The page's own insights call shares the edge and must keep working.
      const isSpendProbe = opts?.params?.fields === "spend";
      if (isSpendProbe && insightsThrows) throw new Error("boom");
      return { data: isSpendProbe ? insightsRows : [] };
    }
    return { id: "123", name: "C", effective_status: "ACTIVE", configured_status: "ACTIVE" };
  });
}

// ⚠️ BRACES, NOT A CONCISE ARROW. `() => requestMock.mockReset()` RETURNS the
// mock, and vitest treats a value returned from beforeEach as a teardown
// function — so it calls the mock itself, with no arguments, after every test.
// The implementation then throws on the undefined endpoint and every test in
// the file fails with an error from a line that looks entirely innocent.
beforeEach(() => {
  requestMock.mockReset();
});

describe("getCampaign carries spend status", () => {
  it("reports a campaign that has spent as spending", async () => {
    mockCampaign({ insightsRows: [{ spend: "12.34" }] });
    const c = await getCampaign("tok", "123");
    expect(c.isSpending).toBe(true);
    expect(c.spendStatusUnknown).toBe(false);
  });

  /**
   * ⚠️ AN EMPTY DATA SET IS AN ANSWER, NOT A FAILURE. Meta returns no rows for a
   * window with no delivery, which is precisely "spent nothing". Treating that
   * as unknown would make every genuinely idle campaign read as live.
   */
  it("reads no rows as a real zero, not as unknown", async () => {
    mockCampaign({ insightsRows: [] });
    const c = await getCampaign("tok", "123");
    expect(c.isSpending).toBe(false);
    expect(c.spendStatusUnknown).toBe(false);
  });

  /**
   * ⚠️ AND A FAILED CALL IS NOT A ZERO. Not knowing whether a campaign is
   * spending is different from knowing it isn't, and only one of the two should
   * put "Idle on Meta" (which reads as "this is broken") on the screen.
   */
  it("marks a failed lookup unknown rather than not-spending", async () => {
    mockCampaign({ insightsRows: [], insightsThrows: true });
    const c = await getCampaign("tok", "123");
    expect(c.isSpending).toBe(false);
    expect(c.spendStatusUnknown).toBe(true);
  });

  // Same 7-day window the account-wide probe uses, so the campaigns list and the
  // campaign page can never disagree about whether one campaign is spending.
  it("asks the same 7-day question the list asks", async () => {
    mockCampaign({ insightsRows: [{ spend: "1" }] });
    await getCampaignSpendStatus("tok", "123");
    const probe = requestMock.mock.calls.find(([, o]) => o?.params?.fields === "spend");
    expect(probe?.[1]?.params?.date_preset).toBe("last_7d");
  });
});
