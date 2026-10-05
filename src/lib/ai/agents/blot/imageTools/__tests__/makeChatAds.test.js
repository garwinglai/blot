/**
 * makeChatAds: the chat's ad goes through the one writer and the v2 render, carrying the ads
 * already made, and a picture the owner described is put on it.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const writeAdIdeas = vi.fn();
const renderV2Creative = vi.fn();
const emitGeneratedImage = vi.fn();
const drawOwnerPicture = vi.fn();
const promptOnPickedBets = vi.fn();
vi.mock("@/lib/ads/creative/v2/pickBets", () => ({ promptOnPickedBets: (...a) => promptOnPickedBets(...a) }));
vi.mock("@/lib/ads/creative/v2/writeAdIdeas", async (orig) => ({ ...(await orig()), writeAdIdeas: (...a) => writeAdIdeas(...a) }));
vi.mock("@/lib/ads/creative/v2/render/renderV2Creative", () => ({ renderV2Creative: (...a) => renderV2Creative(...a) }));
vi.mock("@/lib/ads/creative/v2/drawOwnerPicture", () => ({ drawOwnerPicture: (...a) => drawOwnerPicture(...a) }));
vi.mock("../emitGeneratedImage", () => ({ emitGeneratedImage: (...a) => emitGeneratedImage(...a) }));
vi.mock("@/lib/ads/creative/v2/adProfile", () => ({ researchForAd: async () => ({ sections: { product: { title: "Pad", price_display: "$49" } } }) }));
vi.mock("@/lib/ads/creative/v2/adsAlreadyMade", async (orig) => ({ ...(await orig()), adsAlreadyMade: async () => ['- Price: "Half the cost"'] }));
vi.mock("@/lib/ads/creative/resolveBrandLogo", () => ({ resolveBrandLogoUrl: async () => "https://x/logo.png" }));
vi.mock("@/services/brand/businessFacts", () => ({ loadCustomerQuotes: async () => [] }));
vi.mock("@/lib/ads/campaignFlow/checkRejections", () => ({ recordCheckRejection: async () => {} }));

const { makeChatAds, CHAT_RENDER_BUDGET_MS } = await import("../makeChatAds");

const idea = (over = {}) => ({
  who: "w", feel: "f", awareness: "problem_aware", argument: "Time saved", why: "y", format: "chat", why_it_stops: "s",
  picture: 'A chat that says "Done by 9"', on_image_words: "Done by 9", render: "designed", photo: null,
  headline: "Done by 9am", primary_text: "pt", description: "d", cta: "SHOP_NOW", kind: "chat_demo", hook_type: "bold_claim", offer: "none", ...over,
});
const ctx = { supabase: {}, userId: "u", brandKit: { business_name: "Acme", colors: [{ role: "primary", hex: "#123456" }] }, conversation: null };
const product = { productId: "p1", productUrls: ["https://x/p.png"], title: "Pad" };

beforeEach(() => {
  writeAdIdeas.mockReset().mockResolvedValue({ object: { buyer_read: "b", ads: [idea()] }, firstFaults: [], faults: [] });
  renderV2Creative.mockReset().mockResolvedValue({ imageResult: { ok: true, url: "https://fal/x.png", width: 1080, height: 1350 }, instruction: "[creative v2 · designed · chat] …" });
  emitGeneratedImage.mockReset().mockResolvedValue({ id: "img_1" });
  drawOwnerPicture.mockReset().mockResolvedValue({ hook: "Their words", photo: "a shoe", picks: null, render: "designed" });
  promptOnPickedBets.mockReset().mockResolvedValue("PICKED PROMPT");
});

describe("makeChatAds", () => {
  it("in plain chat, writes from what the owner said with no history, with one repair", async () => {
    await makeChatAds(ctx, { product, ownerSaid: "about speed", count: 1, aspectRatio: "4:5" });
    const { prompt, repairs } = writeAdIdeas.mock.calls[0][0];
    expect(prompt).not.toMatch(/ALREADY TESTED|Half the cost/);
    expect(prompt).toMatch(/\[THE OWNER ASKED\][^\n]*about speed/);
    expect(repairs).toBe(1);
  });

  it("on a live campaign, writes from what the campaign already tested", async () => {
    await makeChatAds({ ...ctx, activeCampaignId: "c1" }, { product, ownerSaid: "you pick", aspectRatio: "4:5" });
    expect(writeAdIdeas.mock.calls[0][0].prompt).toMatch(/WHAT THIS CAMPAIGN HAS ALREADY TESTED[\s\S]*Half the cost/);
  });

  it("draws picked ideas as offered, without writing again", async () => {
    const out = await makeChatAds(ctx, { product, ideas: [idea({ argument: "Picked" })], ownerSaid: "Make idea 1", aspectRatio: "4:5" });
    expect(writeAdIdeas).not.toHaveBeenCalled();
    expect(out.ads[0].ad.label).toBe("Picked");
  });

  it("draws on the v2 road inside the chat's budget and names the card by the ad", async () => {
    const out = await makeChatAds(ctx, { product, ownerSaid: "go", aspectRatio: "4:5" });
    const args = renderV2Creative.mock.calls[0][0];
    expect(args).toMatchObject({ productUrls: ["https://x/p.png"], logoUrl: "https://x/logo.png", budgetMs: CHAT_RENDER_BUDGET_MS, aspectRatio: "4:5" });
    expect(args.brand).toMatchObject({ name: "Acme", color: "#123456" });
    expect(args.facts).toContain("$49");
    expect(emitGeneratedImage.mock.calls[0][0]).toMatchObject({ prompt: 'Time saved. On the image: "Done by 9"', generationPrompt: expect.stringMatching(/^\[creative v2/) });
    expect(out.ads[0].entry).toEqual({ id: "img_1" });
  });

  it("puts a described picture on the ad, their words on the image", async () => {
    const out = await makeChatAds(ctx, { product, ownerSaid: "like this", picture: "a split screen", aspectRatio: "4:5" });
    expect(drawOwnerPicture).toHaveBeenCalledWith(expect.objectContaining({ angle: "Time saved" }), "a split screen", expect.any(Object));
    expect(out.ads[0].ad.hook).toBe("Their words");
    expect(out.ads[0].ad.design.owner_described).toBe(true);
  });

  it("never flags the writer's picture when the owner's replaces it", async () => {
    await makeChatAds(ctx, { product, ownerSaid: "go", aspectRatio: "4:5" });
    const plain = writeAdIdeas.mock.calls[0][0].check({ ads: [idea()] });
    expect(plain.join(" ")).toMatch(/already says it/);
    await makeChatAds(ctx, { product, ownerSaid: "go", picture: "a chat that says Done by 9", aspectRatio: "4:5" });
    const described = writeAdIdeas.mock.calls[1][0].check({ ads: [idea()] });
    expect(described.join(" ")).not.toMatch(/already says it/);
  });

  it("keeps the other ads when one fails to draw", async () => {
    writeAdIdeas.mockResolvedValue({ object: { buyer_read: "b", ads: [idea(), idea({ argument: "Calm" })] }, firstFaults: [], faults: [] });
    renderV2Creative.mockResolvedValueOnce({ imageResult: { ok: false, error: "timed out" } });
    const out = await makeChatAds(ctx, { product, ownerSaid: "two", count: 2, aspectRatio: "4:5" });
    expect(out.ads.map((a) => Boolean(a.entry))).toEqual([false, true]);
    expect(out.ads[0].error).toBe("timed out");
  });
});

describe("an image asked for outside a campaign (owner call 2026-10-02)", () => {
  it("writes no copy and shows none", async () => {
    const { chatIdeasSchema } = await import("@/lib/ads/creative/v2/ideaSchema");
    const { chatAdResult } = await import("../generateAdSchema");
    const keys = Object.keys(chatIdeasSchema(1, { copy: false }).shape.ads.element.shape);
    expect(keys).not.toContain("headline");
    expect(keys).not.toContain("primary_text");
    expect(Object.keys(chatIdeasSchema(1).shape.ads.element.shape)).toContain("headline");
    const out = chatAdResult({ ads: [{ entry: { id: "img1" }, idea: { argument: "Wool, not plastic" }, ad: { hook: "Wool." } }] });
    expect(out.ads[0]).toEqual({ image_id: "img1", argues: "Wool, not plastic", on_the_image: "Wool." });
    expect(out.say).toMatch(/no copy/);
  });
});

describe("what the drawing has and what is still off (reference trial 2026-10-03)", () => {
  it("gets what is left of the turn, never more than a build ad, and 150s with no turn", async () => {
    const { chatRenderBudget } = await import("../makeChatAds");
    const now = 1_000_000;
    expect(chatRenderBudget({ turnStartedAt: now - 30000 }, now)).toBe(190000);
    expect(chatRenderBudget({ turnStartedAt: now - 70000 }, now)).toBe(170000);
    expect(chatRenderBudget({ turnStartedAt: now - 280000 }, now)).toBe(0);
    expect(chatRenderBudget({}, now)).toBe(CHAT_RENDER_BUDGET_MS);
  });

  it("says a fault still on a picture, by ad", async () => {
    const { chatAdResult } = await import("../generateAdSchema");
    const out = chatAdResult({ ads: [
      { entry: { id: "a" }, idea: { argument: "x" }, ad: { hook: "h" }, stillOff: [] },
      { entry: { id: "b" }, idea: { argument: "y" }, ad: { hook: "h" }, stillOff: ['"Your ad fixes" is hidden under another element'] },
    ] });
    expect(out.still_off).toEqual(['Ad 2: "Your ad fixes" is hidden under another element']);
    expect(chatAdResult({ ads: [{ entry: { id: "a" }, idea: { argument: "x" }, ad: {} }] }).still_off).toBeUndefined();
  });
});

describe("a screenshot's photo note stays with the drawing (trial 2026-10-03)", () => {
  it("never reaches the owner as a line to check, while a real flag does", async () => {
    const photo = "A wooden desk with a closed laptop beside it.";
    const { deviceInPhoto } = await import("@/lib/ads/creative/v2/reference/referenceBrief");
    const [deviceNote] = deviceInPhoto([{ photo }], true);
    writeAdIdeas.mockResolvedValue({ object: { buyer_read: "b", ads: [idea({ photo })] }, firstFaults: [], faults: [deviceNote, "1 says a number nothing gives"] });
    const { checkThese } = await makeChatAds(ctx, { product, ownerSaid: "on a phone", count: 1, aspectRatio: "4:5", screenUrl: "https://x/s.png" });
    expect(checkThese).toEqual(["1 says a number nothing gives"]);
  });
});

describe("a new take on an ad the campaign has (2026-10-05)", () => {
  it("sends back the same words or picture, and lets the same argument through", async () => {
    const { sameTake } = await import("../makeChatAds");
    const ad = { words: "Done by 9am", picture: "A founder's phone shows a chat with Blot at nine in the morning, coffee beside it" };
    expect(sameTake([{ on_image_words: "Done by 9am today", picture: "x" }], ad)[0]).toMatch(/same argument, new words/);
    expect(sameTake([{ on_image_words: "Your weekly report, written", picture: "A founder's phone shows a chat with Blot at nine in the morning, coffee beside it on a desk" }], ad)[0]).toMatch(/a new picture/);
    expect(sameTake([{ on_image_words: "Your weekly report, written", picture: "A printed report on a kitchen table" }], ad)).toEqual([]);
    expect(sameTake([{ on_image_words: "x" }], null)).toEqual([]);
  });
});

describe("ideas for a campaign's ad never offer one of its ads again (dogfood 2026-10-05)", () => {
  it("drops an idea still re-arguing an ad, and keeps a set with nothing left", async () => {
    const { withoutRepeats } = await import("../makeChatAds");
    const made = ['- One product photo becomes 20 ad creatives in 10 minutes: "1 photo in. 20 ads out." | picture: a grid'];
    const set = { ads: [{ argument: "Agency-level work without the retainer", on_image_words: "Agency vs. Blot" }, { argument: "One product photo becomes 20 different ad creatives in ten minutes", on_image_words: "1 photo. 20 ads. 10 minutes." }] };
    expect(withoutRepeats(set, made).ads.map((a) => a.on_image_words)).toEqual(["Agency vs. Blot"]);
    const lone = { ads: [set.ads[1]] };
    expect(withoutRepeats(lone, made)).toBe(lone);
  });
});

describe("when Blot chooses what an ad argues, the bets are picked first (owner call 2026-10-05)", async () => {
  const { writeChatIdeas } = await import("../makeChatAds");
  it("picks for ideas and for an ad the owner said nothing about, and not when they said what it argues", async () => {
    await writeChatIdeas(ctx, { product, kind: "ideas", count: 3 });
    expect(promptOnPickedBets.mock.calls[0][0]).toMatchObject({ count: 3 });
    expect(writeAdIdeas.mock.calls[0][0].prompt).toBe("PICKED PROMPT");
    await writeChatIdeas(ctx, { product, kind: "chat", ownerSaid: "This ad argues: speed" });
    expect(promptOnPickedBets).toHaveBeenCalledTimes(1);
    await writeChatIdeas(ctx, { product, kind: "chat", newTakeOf: [{ words: "x" }] });
    expect(promptOnPickedBets).toHaveBeenCalledTimes(1);
  });
  it("writes as before when the picking failed", async () => {
    promptOnPickedBets.mockResolvedValueOnce(null);
    await writeChatIdeas(ctx, { product, kind: "ideas", count: 3 });
    expect(writeAdIdeas.mock.calls[0][0].prompt).toContain("Offer 3, each a different angle");
  });
});
