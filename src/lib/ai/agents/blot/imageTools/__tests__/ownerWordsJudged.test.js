import { describe, it, expect, vi } from "vitest";

const writeAdIdeas = vi.fn(async () => ({ object: { ads: [{ argument: "Fast shipping", on_image_words: "Ships in 2 days." }] }, firstFaults: [], faults: [] }));
const writeDescribedAd = vi.fn(async () => ({ idea: { argument: "theirs" }, checkThese: [] }));
vi.mock("@/lib/ads/creative/v2/writeAdIdeas", async (orig) => ({ ...(await orig()), writeAdIdeas: (...a) => writeAdIdeas(...a) }));
vi.mock("@/lib/ads/creative/v3/describedAd", () => ({ writeDescribedAd: (...a) => writeDescribedAd(...a) }));
vi.mock("@/lib/ads/creative/v3/askedWords", () => ({ wordsTheyAsked: async () => null }));
vi.mock("@/lib/ads/creative/v2/adProfile", () => ({ researchForAd: async () => ({ sections: {} }) }));
vi.mock("@/lib/ads/creative/v2/adsAlreadyMade", () => ({ adsAlreadyMade: async () => [], chatAdSummary: () => "" }));
vi.mock("@/lib/ads/creative/v2/offeredBefore", () => ({ offeredBefore: async () => [] }));
vi.mock("@/lib/ads/campaignFlow/checkRejections", () => ({ recordCheckRejection: async () => {} }));
vi.mock("@/lib/billing/credits", () => ({ meterFor: () => null }));
const { writeChatIdeas, makeChatAds } = await import("../makeChatAds");

/**
 * A live campaign's new ad (2026-11-18): the owner said "we now ship in 2 days", the file says 5 to 7.
 * The claims check has to know they said it, or it rewrites their new fact away.
 */
const ctx = { activeCampaignId: "c1", history: [{ role: "user", content: "make a new ad for the campaign" }], userMessage: "Mention we now ship in 2 days.", conversation: {} };

describe("the claims check hears what the owner said, on a live campaign too", () => {
  it("an ad written from an angle", async () => {
    await writeChatIdeas(ctx, { product: { productId: "p1" }, angles: ["Fast shipping"] });
    expect(writeAdIdeas.mock.calls[0][0].ownerSaid).toMatch(/ship in 2 days/);
  });
  it("an ad the owner described", async () => {
    await makeChatAds({ ...ctx, comped: true }, { product: { productId: "p1", productUrls: [] }, picture: "a box on a porch", aspectRatio: "4:5" }).catch(() => {});
    expect(writeDescribedAd.mock.calls[0][0].ownerSaid).toMatch(/ship in 2 days/);
  });
});
