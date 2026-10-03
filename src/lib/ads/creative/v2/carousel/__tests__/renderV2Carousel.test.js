/**
 * Drawing a carousel: every photo at once, card 1's layout first, the rest at once on its look, and
 * each card handed back as it lands so a run that ends mid-carousel resumes (2026-10-03).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const events = [];
const renderV2Creative = vi.fn();
const photoFor = vi.fn();
vi.mock("../../render/renderV2Creative", () => ({
  renderV2Creative: (...a) => renderV2Creative(...a),
  photoFor: (...a) => photoFor(...a),
}));
vi.mock("../../render/onceMoreOnReset", () => ({ onceMoreOnReset: (fn) => fn() }));

const { renderV2Carousel } = await import("../renderV2Carousel");
const { cardLine } = await import("../../render/writeAdHtml");

const card = (n, over = {}) => ({ job: `job ${n}`, picture: `Picture ${n}`, on_image_words: `Words ${n}`, render: "photo", photo: `Photo ${n}`, headline: `H${n}`, description: "", ...over });
const idea = { argument: "Wool, not oil", why: "y", awareness: "problem_aware", format: "carousel", primary_text: "p", cta: "SHOP_NOW", kind: "product_hero", hook_type: "bold_claim", offer: "none", cards: [card(1), card(2), card(3, { render: "designed", photo: null })] };

beforeEach(() => {
  events.length = 0;
  photoFor.mockReset().mockImplementation(async ({ ad }) => { events.push(`photo:${ad.hook}`); return { result: { ok: true, url: `https://p/${ad.hook}` }, prompt: "p" }; });
  renderV2Creative.mockReset().mockImplementation(async ({ card: c, setLook }) => {
    events.push(`draw:${c.index}:${setLook ? "look" : "none"}`);
    return { imageResult: { ok: true, url: `https://c/${c.index}.png` }, html: `<html>card ${c.index}</html>`, overflow: [] };
  });
});

describe("renderV2Carousel", () => {
  it("starts every photo first, draws card 1, then the rest on card 1's look", async () => {
    const landed = [];
    const out = await renderV2Carousel({ idea, brand: { name: "Allbirds" }, onCard: (i) => landed.push(i) });
    expect(events.slice(0, 2)).toEqual(["photo:Words 1", "photo:Words 2"]);
    expect(events.indexOf("draw:0:none")).toBeLessThan(events.indexOf("draw:1:look"));
    expect(renderV2Creative.mock.calls[1][0].setLook).toEqual({ url: "https://c/0.png", html: "<html>card 0</html>" });
    expect(renderV2Creative.mock.calls.every(([a]) => a.aspectRatio === "1:1" && a.card.count === 3)).toBe(true);
    expect(out.map((c) => c.index)).toEqual([0, 1, 2]);
    expect(landed.sort()).toEqual([0, 1, 2]);
  });

  it("resumes: only the missing cards are drawn, on the look card 1 already set", async () => {
    await renderV2Carousel({ idea, brand: { name: "A" }, done: [{ index: 0, url: "https://c/0.png", html: "<html>kept</html>" }, { index: 1, url: "u", html: "h" }] });
    expect(renderV2Creative).toHaveBeenCalledTimes(1);
    expect(renderV2Creative.mock.calls[0][0]).toMatchObject({ card: { index: 2 }, setLook: { html: "<html>kept</html>" } });
    expect(photoFor).not.toHaveBeenCalled();
  });

  it("stops after card 1 when it fails, since there is no look to follow", async () => {
    renderV2Creative.mockImplementationOnce(async () => ({ imageResult: { ok: false, error: "timed out" } }));
    const out = await renderV2Carousel({ idea, brand: { name: "A" } });
    expect(out).toHaveLength(1);
    expect(renderV2Creative).toHaveBeenCalledTimes(1);
  });

  it("draws every card at once with no look when asked (the timing trial)", async () => {
    await renderV2Carousel({ idea, brand: { name: "A" }, together: true });
    expect(renderV2Creative.mock.calls.every(([a]) => !a.setLook)).toBe(true);
  });
});

describe("the layout's card line", () => {
  it("tells card 1 it sets the look, and the rest to follow card 1's HTML", () => {
    expect(cardLine({ index: 0, count: 4 })).toMatch(/card 1 of 4.*sets the look of every card/);
    expect(cardLine({ index: 2, count: 4 }, { url: "u", html: "<div>x</div>" })).toMatch(/card 3 of 4[\s\S]*<div>x<\/div>/);
  });
});
