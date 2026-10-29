import { describe, it, expect, vi } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("../liveWrite", () => ({ editAd: vi.fn(async () => ({})) }));
const { toFormCreative, liveChange, liveAdSource } = await import("../liveAdSource");
const { AdFormSourceProvider } = await import("../../CreativesTab/CreativeEditableFields/adFormSource");
const { default: HeadlineField } = await import("../../CreativesTab/CreativeEditableFields/fields/HeadlineField");
const { editAd } = await import("../liveWrite");

const AD = {
  id: "ad1",
  creative: { body: "Main words", headline: "Big line", description: "Small line", callToAction: "SHOP_NOW", linkUrl: "https://shop.com", imageUrl: "https://cdn/i.jpg", objectStorySpec: {} },
};

/**
 * ⚠️ THE SETUP TAB RENDERS THE DRAFT'S AD FORM. These pin the two seams that make
 * that safe: a live ad reads as a draft creative, and a form save becomes exactly
 * one confirmed editAd call — or none, when nothing Meta holds changed.
 */
describe("toFormCreative", () => {
  it("puts a live ad's words, button, link and picture where the draft form reads them", () => {
    const c = toFormCreative(AD, { adIndex: 2, adSetIndex: 1 });
    expect(c.copy.primary_texts[0].text).toBe("Main words");
    expect(c.copy.headlines[0].text).toBe("Big line");
    expect(c.cta).toBe("SHOP_NOW");
    expect(c.landing_url).toBe("https://shop.com");
    expect(c.asset_url).toBe("https://cdn/i.jpg");
    expect(c.asset_id).toBeNull();
    expect([c.ad_index, c.ad_set_index]).toEqual([2, 1]);
  });

  it("marks a video ad by its video id and draws its thumbnail", () => {
    const c = toFormCreative({ creative: { videoId: "v", thumbnailUrl: "https://cdn/t.jpg" } });
    expect(c.is_video).toBe(true);
    expect(c.asset_url).toBe("https://cdn/t.jpg");
  });
});

describe("liveChange", () => {
  const copy = (over = {}) => ({ ...toFormCreative(AD).copy, ...over });

  it("finds the one copy line that changed", () => {
    expect(liveChange("copy", copy({ headlines: [{ text: "New line " }] }), AD)).toEqual({ field: "headline", value: "New line" });
  });

  it("is null when the words did not change, so no confirm opens", () => {
    expect(liveChange("copy", copy(), AD)).toBeNull();
    expect(liveChange("cta", "SHOP_NOW", AD)).toBeNull();
    expect(liveChange("landing_url", "https://shop.com ", AD)).toBeNull();
  });

  it("maps the button and the destination onto editAd's fields", () => {
    expect(liveChange("cta", "LEARN_MORE", AD)).toEqual({ field: "cta", value: "LEARN_MORE" });
    expect(liveChange("landing_url", "https://shop.com/new", AD)).toEqual({ field: "link", value: "https://shop.com/new" });
  });
});

describe("liveAdSource.persist", () => {
  it("writes to Meta only after the owner confirms", async () => {
    const confirm = vi.fn();
    const source = liveAdSource({ ad: AD, confirm });
    const saved = source.persist({ rowKey: "cta", value: "LEARN_MORE" });
    expect(editAd).not.toHaveBeenCalled();
    const onStage = vi.fn();
    await confirm.mock.calls[0][0].run({ onStage });
    await saved;
    // The step callback rides along so the checklist ticks with Meta's real calls.
    expect(editAd).toHaveBeenCalledWith("ad1", { edit: "copy", field: "cta", value: "LEARN_MORE" }, { onStage });
  });

  it("asks for the live-edit checklist, so Continue shows Meta's steps instead of a spinner", () => {
    const confirm = vi.fn();
    liveAdSource({ ad: AD, confirm }).persist({ rowKey: "cta", value: "LEARN_MORE" });
    expect(confirm.mock.calls[0][0].steps.map((s) => s.key)).toEqual(["read", "build", "attach", "confirm", "record"]);
  });

  it("rejects as a cancel when the owner closes the confirm, so the field reverts", async () => {
    const confirm = vi.fn();
    const saved = liveAdSource({ ad: AD, confirm }).persist({ rowKey: "cta", value: "LEARN_MORE" });
    confirm.mock.calls[0][0].onCancel();
    await expect(saved).rejects.toMatchObject({ cancelled: true });
  });
});

describe("the draft's fields under a live source", () => {
  const render = (ad) => renderToStaticMarkup(
    h(AdFormSourceProvider, { value: liveAdSource({ ad, confirm: () => {} }) },
      h(HeadlineField, { planId: null, adIndex: 0, creative: toFormCreative(ad) })),
  );

  it("offers no alternate wordings, which a live ad cannot hold", () => {
    const html = render(AD);
    expect(html).toContain('value="Big line"');
    expect(html).not.toContain("<fieldset disabled");
    expect(html).not.toContain("Add another wording");
  });

  it("still offers them on a draft, where the form is the same component", () => {
    const html = renderToStaticMarkup(h(HeadlineField, { planId: "p", adIndex: 0, creative: toFormCreative(AD) }));
    expect(html).toContain("Add another wording");
  });

  it("locks the line on a flexible creative, inside a disabled fieldset", () => {
    const html = render({ ...AD, creative: { ...AD.creative, assetFeedSpec: { titles: [{ text: "a" }] } } });
    expect(html).toContain("<fieldset disabled");
  });
});
