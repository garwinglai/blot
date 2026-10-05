import { describe, it, expect, vi, beforeEach } from "vitest";

const writeAdIdeas = vi.fn();
const promptOnPickedBets = vi.fn();
vi.mock("@/lib/ads/creative/v2/writeAdIdeas", async (orig) => ({ ...(await orig()), writeAdIdeas: (...a) => writeAdIdeas(...a) }));
vi.mock("@/lib/ads/creative/v2/pickBets", () => ({ promptOnPickedBets: (...a) => promptOnPickedBets(...a) }));
vi.mock("@/lib/ads/creative/v2/offeredBefore", () => ({ offeredBefore: async () => ["- a seen bet"] }));
vi.mock("@/lib/billing/credits", () => ({ meterFor: () => null }));
vi.mock("@/lib/ads/campaignFlow/checkRejections", () => ({ recordCheckRejection: async () => {} }));

const { writeAdsForTool } = await import("../writeAdsForTool");
const research = { intake: { daily_budget_cents: 5000 }, sections: {} };

beforeEach(() => {
  writeAdIdeas.mockReset().mockResolvedValue({ object: { ads: [] }, firstFaults: [], faults: [] });
  promptOnPickedBets.mockReset().mockResolvedValue("PICKED");
});

describe("a first menu picks its bets before any ad (owner call 2026-10-05)", () => {
  it("picks the menu's bets, knowing what the owner has seen, and writes on them", async () => {
    await writeAdsForTool({ conversation: null }, { kind: "menu", research, productId: "p", check: () => [] });
    const [args] = promptOnPickedBets.mock.calls[0];
    expect(args).toMatchObject({ offered: ["- a seen bet"], forMenu: true });
    expect(args.count).toBeGreaterThanOrEqual(3);
    expect(writeAdIdeas.mock.calls[0][0].prompt).toBe("PICKED");
  });

  it("writes the menu as before when the picking failed, and never picks for more ads under a menu", async () => {
    promptOnPickedBets.mockResolvedValueOnce(null);
    await writeAdsForTool({ conversation: null }, { kind: "menu", research, productId: "p", check: () => [] });
    expect(writeAdIdeas.mock.calls[0][0].prompt).toContain("WHAT THIS OWNER HAS ALREADY SEEN FROM YOU");
    await writeAdsForTool({ conversation: null }, { kind: "more", research, productId: "p", check: () => [], anglePick: null });
    expect(promptOnPickedBets).toHaveBeenCalledTimes(1);
  });
});
