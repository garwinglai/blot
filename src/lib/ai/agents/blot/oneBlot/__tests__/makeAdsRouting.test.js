import { describe, it, expect, vi, beforeEach } from "vitest";

const writeDescribedAd = vi.fn();
const writeAdIdeas = vi.fn();
const wordsTheyAsked = vi.fn();
vi.mock("@/lib/ads/creative/v3/describedAd", () => ({ writeDescribedAd: (...a) => writeDescribedAd(...a) }));
vi.mock("@/lib/ads/creative/v3/askedWords", () => ({ wordsTheyAsked: (...a) => wordsTheyAsked(...a) }));
vi.mock("@/lib/ads/creative/v2/writeAdIdeas", async (orig) => ({ ...(await orig()), writeAdIdeas: (...a) => writeAdIdeas(...a) }));
vi.mock("@/lib/ads/creative/v2/adProfile", () => ({ researchForAd: async () => ({ sections: {} }) }));
vi.mock("../../imageTools/resolveAdProduct", () => ({ resolveAdProduct: async () => ({ ok: true, productId: "p1" }), productNotResolved: (x) => x }));
const drawChatAds = vi.fn(async (_c, { ideas }) => ideas.map((idea, i) => ({ entry: { id: `img${i}` }, idea, ad: { hook: idea.on_image_words } })));
vi.mock("../../imageTools/makeChatAds", () => ({ drawChatAds: (...a) => drawChatAds(...a) }));
vi.mock("../../imageTools/chatAdProgress", () => ({ chatAdProgress: () => ({ next() {}, settle() {}, fail() {} }) }));
vi.mock("@/lib/billing/credits", () => ({ meterFor: () => null }));
const { createMakeAdsTool } = await import("../makeAds");

beforeEach(() => {
  writeDescribedAd.mockReset().mockResolvedValue({ idea: { argument: "theirs", on_image_words: "AI that runs your meta ads" }, checkThese: [] });
  writeAdIdeas.mockReset().mockResolvedValue({ object: { ads: [{ argument: "blot's", on_image_words: "x" }] }, faults: [] });
  wordsTheyAsked.mockReset().mockResolvedValue("AI that runs your meta ads");
});

describe("make_ads sends each ad to the right writer (dogfood 2026-10-28)", () => {
  it("an ad the owner described is made exactly, its words read off their quotes; Blot's idea gets the craft writer", async () => {
    const theirs = 'Left side says "AI that runs your meta ads", right side a jewelry shot';
    await createMakeAdsTool({ history: [], userMessage: "make it" }).execute({ ads: [{ angle: "their split ad", picture: theirs, exact: true }, { angle: "Founders turned away by agencies" }] });
    expect(writeDescribedAd).toHaveBeenCalledTimes(1);
    expect(writeDescribedAd.mock.calls[0][0]).toMatchObject({ description: theirs, words: "AI that runs your meta ads" });
    expect(wordsTheyAsked.mock.calls[0][0]).toBe(theirs);
    expect(writeAdIdeas).toHaveBeenCalledTimes(1);
    expect(writeAdIdeas.mock.calls[0][0].prompt).toMatch(/Founders turned away by agencies/);
  });
});

describe("the writer reads the angle as settled, not as the owner's words (owner call 2026-11-04)", () => {
  it("puts it under THE ANGLES, with no copy or set rules for one image", async () => {
    await createMakeAdsTool({ history: [], userMessage: "make it" }).execute({ ads: [{ angle: "Founders turned away by agencies" }] });
    const { prompt } = writeAdIdeas.mock.calls[0][0];
    expect(prompt).toMatch(/THE ANGLES, settled with the owner in this chat:\n1\. Founders turned away by agencies/);
    // Their own words are there (not Blot's angle): what they state about the business wins.
    expect(prompt).toMatch(/\[THE OWNER ASKED\][^\n]*"make it"[^\n]*wins over \[THE CLIENT\]/);
    expect(prompt).not.toMatch(/The primary text, 125 characters|Each ad is a different bet|Six ads with one skeleton/);
  });
});

describe("the owner's screenshot reaches the ad in plain chat (2026-11-19)", () => {
  it("tells the writer to place it, and hands it to the drawing", async () => {
    const screen = "https://cdn/screen.jpg";
    await createMakeAdsTool({ history: [], userMessage: "show this screen" }).execute({ ads: [{ angle: "Catches the number first" }, { angle: "theirs", picture: "My screen on a laptop", exact: true }], screen_image_url: screen });
    expect(writeAdIdeas.mock.calls[0][0].prompt).toMatch(/\[THE OWNER'S SCREENSHOT\]/);
    expect(writeDescribedAd.mock.calls[0][0].screen).toBe(true);
    expect(drawChatAds.mock.calls.at(-1)[1].screenUrl).toBe(screen);
  });
});
