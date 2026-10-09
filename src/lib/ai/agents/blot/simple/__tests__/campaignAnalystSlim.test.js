import { describe, it, expect, afterEach } from "vitest";
import { CAMPAIGN_ANALYST_SLIM, chatViewOf } from "../campaignAnalystSlim";

afterEach(() => { delete process.env.CHAT_ANALYST_VIEW; });

describe("campaign chat, slim instructions", () => {
  it("keeps what protects the owner and what the tools need", () => {
    expect(CAMPAIGN_ANALYST_SLIM).toMatch(/NOTHING CHANGES WITHOUT A YES/);
    expect(CAMPAIGN_ANALYST_SLIM).toMatch(/recheck_landing_page/);
    expect(CAMPAIGN_ANALYST_SLIM).toMatch(/\*\*REANALYZE\*\*/);
    expect(CAMPAIGN_ANALYST_SLIM).toMatch(/propose_creative/);
    expect(CAMPAIGN_ANALYST_SLIM).toMatch(/no reminder tool/);
  });

  it("drops the rulebook", () => {
    expect(CAMPAIGN_ANALYST_SLIM).not.toMatch(/20%/);
    expect(CAMPAIGN_ANALYST_SLIM).not.toMatch(/Audience Network/);
  });

  it("runs on the current view unless switched", () => {
    expect(chatViewOf()).toBe("current");
    process.env.CHAT_ANALYST_VIEW = "slim";
    expect(chatViewOf()).toBe("slim");
  });
});
