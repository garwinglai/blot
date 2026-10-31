import { describe, it, expect, afterEach } from "vitest";
import { CAMPAIGN_ANALYST_SLIM, chatViewOf } from "../campaignAnalystSlim";

afterEach(() => { delete process.env.CHAT_ANALYST_VIEW; });

describe("campaign chat, slim instructions", () => {
  it("keeps what protects the owner and what the tools need", () => {
    expect(CAMPAIGN_ANALYST_SLIM).toMatch(/NOTHING CHANGES WITHOUT A YES/);
    expect(CAMPAIGN_ANALYST_SLIM).toMatch(/page with action recheck/);
    expect(CAMPAIGN_ANALYST_SLIM).toMatch(/\*\*REANALYZE\*\*/);
    expect(CAMPAIGN_ANALYST_SLIM).toMatch(/add_ad_to_campaign/);
    expect(CAMPAIGN_ANALYST_SLIM).toMatch(/no reminder tool/);
  });

  it("drops the rulebook", () => {
    expect(CAMPAIGN_ANALYST_SLIM).not.toMatch(/20%/);
    expect(CAMPAIGN_ANALYST_SLIM).not.toMatch(/Audience Network/);
  });

  it("runs on slim unless rolled back", () => {
    expect(chatViewOf()).toBe("slim");
    process.env.CHAT_ANALYST_VIEW = "current";
    expect(chatViewOf()).toBe("current");
  });
});

describe("the report's date in the chat context", async () => {
  const { reportAgeLine } = await import("@/services/analysis/buildCampaignContext");
  it("says when the report was written and that live data wins", () => {
    const line = reportAgeLine("2026-09-22T06:40:00Z", Date.parse("2026-10-09T12:00:00Z"));
    expect(line).toMatch(/SEP 22, 17 DAYS AGO/);
    expect(line).toMatch(/live sections are true now/);
  });
  it("says nothing without a date", () => {
    expect(reportAgeLine(null)).toBe("");
  });
});
