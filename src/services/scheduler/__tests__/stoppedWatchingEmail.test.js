import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/services/email/campaignAlerts", () => ({ maybeSendAlert: vi.fn(async () => {}) }));
import { maybeSendAlert } from "@/services/email/campaignAlerts";
import { emailStoppedWatching, STOPPED_EMAILS } from "../stoppedWatchingEmail";

// A notifications query that answers with `rows`, whatever the filters.
const admin = (rows = []) => {
  const q = { select: () => q, eq: () => q, gte: () => q, limit: async () => ({ data: rows }) };
  return { from: vi.fn(() => q) };
};

describe("emailStoppedWatching", () => {
  beforeEach(() => maybeSendAlert.mockClear());

  it("emails when a live campaign loses its agent to credits, with the billing link", async () => {
    const sent = await emailStoppedWatching(admin(), { userId: "u1", reason: "out_of_credits", campaignName: "Spring", stillLive: true });
    expect(sent).toBe(true);
    const [, userId, category, payload] = maybeSendAlert.mock.calls[0];
    expect(userId).toBe("u1");
    expect(category).toBe("account_issues");
    expect(payload.body).toContain("still running on Meta");
    expect(payload.ctaPath).toBe("/home?panel=settings&tab=billing");
  });

  it("stays quiet when the campaign is not live, since nothing is spending unwatched", async () => {
    expect(await emailStoppedWatching(admin(), { userId: "u1", reason: "out_of_credits", campaignName: "Spring", stillLive: false })).toBe(false);
    expect(maybeSendAlert).not.toHaveBeenCalled();
  });

  it("never emails for reasons that don't leave live ads unwatched", async () => {
    expect(await emailStoppedWatching(admin(), { userId: "u1", reason: "campaign_not_live", stillLive: true })).toBe(false);
    expect(maybeSendAlert).not.toHaveBeenCalled();
  });

  it("sends once a day per reason, so many campaigns don't mean many emails", async () => {
    expect(await emailStoppedWatching(admin([{ id: "n1" }]), { userId: "u1", reason: "out_of_credits", stillLive: true })).toBe(false);
    expect(maybeSendAlert).not.toHaveBeenCalled();
  });

  it("copy has no em dashes or semicolons", () => {
    for (const c of Object.values(STOPPED_EMAILS)) {
      expect(c.title("X") + c.body("X")).not.toMatch(/[—;]/);
    }
  });
});
