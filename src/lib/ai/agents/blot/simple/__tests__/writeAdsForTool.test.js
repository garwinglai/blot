import { describe, it, expect, vi, beforeEach } from "vitest";

const writeAdIdeas = vi.fn();
vi.mock("@/lib/ads/creative/v2/writeAdIdeas", async (orig) => ({ ...(await orig()), writeAdIdeas: (...a) => writeAdIdeas(...a) }));
vi.mock("@/lib/billing/credits", () => ({ meterFor: () => null }));
vi.mock("@/lib/ads/campaignFlow/checkRejections", () => ({ recordCheckRejection: async () => {} }));

const { writeAdsForTool } = await import("../writeAdsForTool");
const research = { intake: { daily_budget_cents: 5000 }, sections: {} };
const option = (label, over = {}) => ({ label, argument: `${label}, argued`, ...over });
const pick = (options) => ({ current: 1, versions: [{ n: 1, options }], chosen: options, chosen_version: 1, chosen_at: "t" });

beforeEach(() => {
  writeAdIdeas.mockReset().mockResolvedValue({ object: { ads: [] }, firstFaults: [], faults: [] });
});

// Owner call 2026-10-28: the angles are chosen in chat, so the writer writes one ad for each.
describe("the ads for the angles the owner chose", () => {
  it("writes one per angle, with the words and picture they settled, on the research", async () => {
    const anglePick = pick([option("Agency bill", { words: "No retainer.", picture: "An invoice torn in half." }), option("Too small")]);
    await writeAdsForTool({ conversation: null }, { kind: "typed", research, productId: "p", anglePick, onePerAngle: true, check: () => [] });
    const [args] = writeAdIdeas.mock.calls[0];
    expect(args.prompt).toContain("Write one finished ad for each of these angles, in this order.");
    expect(args.prompt).toContain('Words settled with the owner: "No retainer."');
    expect(args.prompt).toContain("Picture settled with the owner: An invoice torn in half.");
    expect(args.research).toBe(research);
  });
});
