import { describe, it, expect, vi, beforeEach } from "vitest";

const writeAdIdeas = vi.fn();
vi.mock("@/lib/ads/creative/v2/writeAdIdeas", async (orig) => ({ ...(await orig()), writeAdIdeas: (...a) => writeAdIdeas(...a) }));
vi.mock("@/lib/ads/creative/v2/offeredBefore", () => ({ offeredBefore: async () => ["- a seen bet"] }));
vi.mock("@/lib/billing/credits", () => ({ meterFor: () => null }));
vi.mock("@/lib/ads/campaignFlow/checkRejections", () => ({ recordCheckRejection: async () => {} }));

const { writeAdsForTool } = await import("../writeAdsForTool");
const research = { intake: { daily_budget_cents: 5000 }, sections: {} };

beforeEach(() => {
  writeAdIdeas.mockReset().mockResolvedValue({ object: { ads: [] }, firstFaults: [], faults: [] });
});

describe("the writer chooses its own bets, knowing what the owner has seen (owner call 2026-10-11)", () => {
  it("writes the menu on the one brief, with what was offered before and the research to judge against", async () => {
    await writeAdsForTool({ conversation: null }, { kind: "menu", research, productId: "p", check: () => [] });
    const [args] = writeAdIdeas.mock.calls[0];
    expect(args.prompt).toContain("WHAT THIS OWNER HAS ALREADY SEEN FROM YOU");
    expect(args.research).toBe(research);
  });
});
