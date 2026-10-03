/**
 * A draft's carousel box on the v2 road: each card saved as it lands, a run that ends mid-carousel
 * resumes with only the missing cards on card 1's look, and the finished set binds in order.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const renderV2Carousel = vi.fn();
const saveImageToAssets = vi.fn();
let creatives = [];
vi.mock("@/lib/ads/creative/v2/carousel/renderV2Carousel", () => ({ renderV2Carousel: (...a) => renderV2Carousel(...a) }));
vi.mock("@/services/assets/saveImageToAssets", () => ({ saveImageToAssets: (...a) => saveImageToAssets(...a) }));
vi.mock("@/services/assets/resolveAssetUrls", () => ({ resolveAssetUrls: async (_s, _u, ids) => Object.fromEntries(ids.map((id) => [id, `https://cdn/${id}.png`])) }));
vi.mock("../../tools/sharedHelpers", () => ({ updateDraft: async (_s, _u, _p, mutate) => { creatives = (await mutate(creatives)).creatives; return creatives; } }));

const { drawV2CarouselBox, isV2Carousel, boundCards } = await import("../buildV2Carousel");

const written = [1, 2, 3].map((n) => ({ job: `j${n}`, picture: `P${n}`, on_image_words: `W${n}`, render: "designed", photo: null, headline: `H${n}`, description: "" }));
const box = (over = {}) => ({ ad_index: 4, angle: { label: "Wool", design: { picture: "P1" }, cards: written }, agreed_copy: { primary_text: "p", cta: "SHOP_NOW" }, ...over });

beforeEach(() => {
  creatives = [box()];
  saveImageToAssets.mockReset().mockImplementation(async ({ fileName }) => ({ success: true, data: { id: `a-${fileName.split("card")[1]}` } }));
  renderV2Carousel.mockReset().mockImplementation(async ({ idea, done, onCard }) => {
    const have = new Set(done.map((d) => d.index));
    const out = [];
    for (let i = 0; i < idea.cards.length; i += 1) {
      if (have.has(i)) continue;
      const res = { index: i, imageResult: { ok: true, url: `https://fal/${i}.png` }, html: `<html>${i}</html>` };
      await onCard(i, res);
      out.push(res);
    }
    return out;
  });
});

describe("a v2 carousel box in the build", () => {
  it("saves each card as it lands, keeps card 1's look, heartbeats, and binds the set in order", async () => {
    const gate = vi.fn(async () => ({ ok: true }));
    const out = await drawV2CarouselBox({ supabase: {}, userId: "u", planId: "plan-123456", box: box(), brand: {}, gate });
    expect(out.cards).toEqual([{ asset_id: "a-1", headline: "H1", description: null }, { asset_id: "a-2", headline: "H2", description: null }, { asset_id: "a-3", headline: "H3", description: null }]);
    expect(creatives[0].carousel_drawn.map((d) => d.index)).toEqual([0, 1, 2]);
    expect(creatives[0].carousel_look).toEqual({ html: "<html>0</html>" });
    expect(gate).toHaveBeenCalledTimes(3);
  });

  it("resumes: only the missing cards are drawn, with card 1's look from the box", async () => {
    const half = box({ carousel_drawn: [{ index: 0, asset_id: "a-1" }], carousel_look: { html: "<html>kept</html>" } });
    const out = await drawV2CarouselBox({ supabase: {}, userId: "u", planId: "plan-123456", box: half, brand: {} });
    expect(renderV2Carousel.mock.calls[0][0].done).toEqual([{ index: 0, url: "https://cdn/a-1.png", html: "<html>kept</html>" }]);
    expect(out.cards.map((c) => c.asset_id)).toEqual(["a-1", "a-2", "a-3"]);
  });

  it("knows a written carousel from a single image, and binds only cards that were drawn", () => {
    expect(isV2Carousel(box())).toBe(true);
    expect(isV2Carousel(box({ angle: { label: "x", design: { picture: "p" } } }))).toBe(false);
    expect(boundCards(written, [{ index: 2, asset_id: "z" }, { index: 0, asset_id: "y" }]).map((c) => c.asset_id)).toEqual(["y", "z"]);
  });
});

const writeChatIdeas = vi.fn();
vi.mock("@/lib/ai/agents/blot/imageTools/makeChatAds", () => ({ writeChatIdeas: (...a) => writeChatIdeas(...a) }));

describe("a campaign ad the writer marked as a carousel", () => {
  const marked = { ad_index: 2, angle: { label: "Wool, not oil", hook: "Wool.", design: { picture: "A shoe on wool", carousel: true } }, agreed_copy: { primary_text: "Most sneakers are plastic." } };

  it("gets its cards written in the build, from the ad the owner picked, and saved before drawing", async () => {
    const { needsCards, writeBoxCards } = await import("../buildV2Carousel");
    expect(needsCards(marked)).toBe(true);
    expect(needsCards({ ...marked, angle: { ...marked.angle, design: { picture: "p" } } })).toBe(false);
    const { asCarouselAd } = await import("@/lib/ads/creative/v2/carousel/carouselIdea");
    writeChatIdeas.mockResolvedValue({ ideas: [asCarouselAd({ argument: "Wool", why: "y", awareness: "problem_aware", format: "f", primary_text: "p", cta: "SHOP_NOW", kind: "product_hero", hook_type: "bold_claim", offer: "none", cards: written })] });
    creatives = [marked];
    const next = await writeBoxCards({}, { supabase: {}, userId: "u", planId: "p", box: marked, creatives, product: { productId: null } });
    expect(writeChatIdeas.mock.calls[0][1]).toMatchObject({ carousel: true, count: 1 });
    expect(writeChatIdeas.mock.calls[0][1].ownerSaid).toMatch(/^Make this ad a carousel[\s\S]*It argues: Wool, not oil[\s\S]*"Wool\."[\s\S]*Most sneakers are plastic/);
    expect(next.angle).toMatchObject({ label: "Wool, not oil", recommended_format: "carousel", design: { carousel: true } });
    expect(creatives[0].angle.cards).toHaveLength(3);
    expect(needsCards(next)).toBe(false);
  });
});
