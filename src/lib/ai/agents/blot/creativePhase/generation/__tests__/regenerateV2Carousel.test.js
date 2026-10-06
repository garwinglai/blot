import { describe, it, expect, vi, beforeEach } from "vitest";

const writeChatIdeas = vi.fn();
const writeAdIdeas = vi.fn();
const renderV2Carousel = vi.fn();
let budget = 180000;
vi.mock("@/lib/ai/agents/blot/imageTools/makeChatAds", async (orig) => ({ ...(await orig()), writeChatIdeas: (...a) => writeChatIdeas(...a), chatRenderBudget: () => budget }));
vi.mock("@/lib/ads/creative/v2/writeAdIdeas", async (orig) => ({ ...(await orig()), writeAdIdeas: (...a) => writeAdIdeas(...a) }));
vi.mock("@/lib/ads/creative/v2/carousel/renderV2Carousel", () => ({ renderV2Carousel: (...a) => renderV2Carousel(...a) }));
vi.mock("@/services/assets/resolveAssetUrls", () => ({ resolveAssetUrls: async (_s, _u, ids) => Object.fromEntries(ids.map((id) => [id, `https://x/${id}.png`])) }));
vi.mock("@/lib/ads/creative/resolveBrandLogo", () => ({ resolveBrandLogoUrl: async () => null }));
vi.mock("@/services/brand/businessFacts", () => ({ loadCustomerQuotes: async () => [] }));

const { regenerateV2Carousel, cardToRedraw, wholeCarouselAsk, carouselCopy } = await import("../regenerateV2Carousel");

const card = (n) => ({ job: `job ${n}`, picture: `picture ${n}`, on_image_words: `words ${n}`, render: "designed", photo: null, headline: `Head ${n}`, description: "" });
const box = {
  ad_index: 1, media_type: "carousel",
  angle: { label: "Time back", hook: "words 1", design: { picture: "picture 1", carousel: true }, cards: [card(1), card(2), card(3)] },
  cards: [{ asset_id: "a1", headline: "Head 1" }, { asset_id: "a2", headline: "Head 2" }, { asset_id: "a3", headline: "Head 3" }],
  carousel_look: { html: "<div>look</div>" },
};
const meter = () => null;
const save = vi.fn(async ({ fileName }) => ({ success: true, data: { id: `new-${fileName.split("-").pop()}` } }));
const drawAll = (count) => async ({ onCard, done }) => {
  const have = new Set(done.map((d) => d.index));
  const out = [];
  for (let i = 0; i < count; i += 1) if (!have.has(i)) { await onCard(i, { imageResult: { ok: true, url: `https://fal/${i}.png` } }); out.push({ index: i, imageResult: { ok: true } }); }
  return out;
};
const args = { supabase: {}, userId: "u", plan: { id: "plan-1234", plan_data: {} }, box, creatives: [box], research: { sections: {} }, brandKit: {}, meter, save };

beforeEach(() => { writeChatIdeas.mockReset(); writeAdIdeas.mockReset(); renderV2Carousel.mockReset(); save.mockClear(); });

describe("regenerating a carousel on the v2 road (migration item 4)", () => {
  it("reads which card was named, and the whole carousel otherwise", () => {
    expect(cardToRedraw(box, 2)).toBe(1);
    expect(cardToRedraw(box, 9)).toBe(null);
    expect(cardToRedraw(box, null)).toBe(null);
    expect(cardToRedraw({ ...box, angle: { label: "x" } }, 1)).toBe(null);
  });

  it("asks for a new take on the same argument, or a new one", () => {
    expect(wholeCarouselAsk(box)).toContain("It argues: Time back.");
    expect(wholeCarouselAsk(box, { ownerAsked: "warmer" })).toContain("The owner wants: warmer");
    expect(wholeCarouselAsk(box, { newAngle: true })).toContain("argues something new");
    expect(carouselCopy({ primary_text: "pt", cta: "LEARN_MORE", cards: [card(1)] }, ["primary_text", "headline"])).toEqual({ primary_text: "pt", headline: "Head 1" });
  });

  it("writes and draws the whole set, card 1 first, and hands back its cards and what they say", async () => {
    const idea = { argument: "Time back", why: "w", primary_text: "pt", cta: "LEARN_MORE", cards: [card(7), card(8)] };
    writeChatIdeas.mockResolvedValue({ ideas: [idea] });
    renderV2Carousel.mockImplementation(drawAll(2));
    const { mediaResult, copyValues } = await regenerateV2Carousel({ ...args, fields: ["primary_text"] });
    expect(writeChatIdeas.mock.calls[0][1]).toMatchObject({ carousel: true, count: 1 });
    expect(writeChatIdeas.mock.calls[0][1].newTakeOf[0]).toMatchObject({ words: "words 1" });
    expect(renderV2Carousel.mock.calls[0][0]).toMatchObject({ done: [], look: null });
    expect(mediaResult.cards).toEqual([{ asset_id: "new-card1", headline: "Head 7", description: null }, { asset_id: "new-card2", headline: "Head 8", description: null }]);
    expect(mediaResult.angle.cards).toHaveLength(2);
    expect(mediaResult.angle.label).toBe("Time back");
    expect(copyValues).toEqual({ primary_text: "pt" });
  });

  it("redraws one card on the look of the cards kept, and leaves the others alone", async () => {
    writeAdIdeas.mockResolvedValue({ object: { ads: [card(9)] }, faults: [] });
    renderV2Carousel.mockImplementation(drawAll(3));
    const { mediaResult } = await regenerateV2Carousel({ ...args, cardNumber: 2, ownerAsked: "outdoors" });
    expect(writeAdIdeas.mock.calls[0][0].prompt).toContain("Write card 2 again and only that card. It keeps its job in the swipe. The owner wants: outdoors");
    const drawArgs = renderV2Carousel.mock.calls[0][0];
    expect(drawArgs.done.map((d) => d.index)).toEqual([0, 2]);
    expect(drawArgs.done[0].html).toBe("<div>look</div>");
    expect(drawArgs.idea.cards[1]).toMatchObject({ headline: "Head 9" });
    expect(mediaResult.cards.map((c) => c.asset_id)).toEqual(["a1", "new-card2", "a3"]);
    expect(mediaResult.card_redrawn).toBe(2);
  });

  it("draws a new card 1 following the card it replaces", async () => {
    writeAdIdeas.mockResolvedValue({ object: { ads: [card(9)] }, faults: [] });
    renderV2Carousel.mockImplementation(drawAll(3));
    await regenerateV2Carousel({ ...args, cardNumber: 1 });
    expect(renderV2Carousel.mock.calls[0][0].look).toEqual({ url: "https://x/a1.png", html: "<div>look</div>" });
  });

  it("makes the cards of an ad built by hand, which has no angle, and names it after what they argue (live test 2026-10-05)", async () => {
    writeChatIdeas.mockResolvedValue({ ideas: [{ argument: "Time back", why: "w", cards: [card(1), card(2)] }] });
    renderV2Carousel.mockImplementation(drawAll(2));
    const bare = { ad_index: 4, media_type: "carousel", asset_id: "img", angle: null, cards: [{ asset_id: "img" }] };
    const { mediaResult } = await regenerateV2Carousel({ ...args, box: bare, creatives: [box, bare] });
    expect(writeChatIdeas.mock.calls[0][1].ownerSaid).toBe("Make this ad a carousel.");
    expect(mediaResult.angle.label).toBe("Time back");
    expect(mediaResult.cards).toHaveLength(2);
  });

  it("draws nothing when the turn has too little left for the whole set", async () => {
    budget = 80000;
    writeChatIdeas.mockResolvedValue({ ideas: [{ argument: "a", cards: [card(1), card(2)] }] });
    const { mediaResult } = await regenerateV2Carousel(args);
    budget = 180000;
    expect(mediaResult.error).toBe("carousel_out_of_time");
    expect(renderV2Carousel).not.toHaveBeenCalled();
  });

  it("changes nothing when a card does not come back", async () => {
    writeChatIdeas.mockResolvedValue({ ideas: [{ argument: "a", cards: [card(1), card(2)] }] });
    renderV2Carousel.mockImplementation(drawAll(1));
    const { mediaResult } = await regenerateV2Carousel(args);
    expect(mediaResult.error).toMatch(/^carousel_partial/);
  });
});

describe("which redo takes the v2 road", async () => {
  const { regeneratesOnV2 } = await import("../regenerateV2");
  it("takes a carousel, and still leaves a video and the owner's own image", () => {
    expect(regeneratesOnV2({ mediaType: "carousel" })).toBe(true);
    expect(regeneratesOnV2({ mediaType: "video" })).toBe(false);
    expect(regeneratesOnV2({ mediaType: "image", box: { provided_image: { use: "drop_in" } } })).toBe(false);
  });
});

describe("one card, checked and shown alone (live test 2026-10-05)", () => {
  it("holds the rewritten card to the checks one ad gets", async () => {
    writeAdIdeas.mockResolvedValue({ object: { ads: [card(9)] }, faults: [] });
    renderV2Carousel.mockImplementation(drawAll(3));
    await regenerateV2Carousel({ ...args, cardNumber: 2 });
    const { check } = writeAdIdeas.mock.calls[0][0];
    expect(check({ ads: [{ ...card(9), on_image_words: "one two three four five six seven eight nine ten" }] }).join(" ")).toMatch(/words on the picture/);
    expect(check({ ads: [card(9)] })).toEqual([]);
  });
});

describe("the approval card for a carousel", async () => {
  vi.mock("@/services/assets/resolveAssetUrls", () => ({ resolveAssetUrls: async (_s, _u, ids) => Object.fromEntries(ids.map((id) => [id, `https://x/${id}.png`])) }));
  const { buildMediaChange } = await import("../buildRegenerationChanges");
  it("shows only the redrawn card, then and now, and still writes the whole set", async () => {
    const cards = [{ asset_id: "new1", headline: "H" }, { asset_id: "a2" }, { asset_id: "a3" }];
    const change = await buildMediaChange({}, "u", box, { cards, card_redrawn: 1, angle: { label: "x" } });
    expect(change).toMatchObject({ label: "Carousel card 1", current_urls: ["https://x/a1.png"], proposed_urls: ["https://x/new1.png"], cards, angle: { label: "x" } });
    expect(change.current).toEqual(["a1", "a2", "a3"]);
    const whole = await buildMediaChange({}, "u", box, { cards });
    expect(whole.label).toBe("Carousel images");
    expect(whole.proposed_urls).toHaveLength(3);
  });
});

describe("what format an ad is", async () => {
  const { resolveAdMediaType } = await import("../regenerateAdMedia");
  it("reads a carousel the owner set with no cards yet as a carousel, not one image", async () => {
    expect(await resolveAdMediaType({}, "u", { media_type: "carousel", cards: [] })).toBe("carousel");
    expect(await resolveAdMediaType({}, "u", { media_type: "image" })).toBe("image");
  });
});
