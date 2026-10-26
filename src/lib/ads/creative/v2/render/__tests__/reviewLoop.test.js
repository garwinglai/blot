import { describe, it, expect, vi, beforeEach } from "vitest";

const draws = [];
vi.mock("../writeAdHtml", () => ({ writeAdHtml: vi.fn(async ({ overflow }) => { draws.push(overflow); return `<html>${draws.length}</html>`; }) }));
vi.mock("../htmlToPng", () => ({ htmlToPng: vi.fn() }));
vi.mock("../reviewAd", async (importOriginal) => ({ ...(await importOriginal()), reviewAd: vi.fn() }));
vi.mock("../inspectRender", () => ({ logoTone: vi.fn(async () => null) }));
vi.mock("@/services/fal/upload", () => ({ uploadToFal: vi.fn(async () => "https://fal/ad.png") }));
vi.mock("@/lib/ai/agents/blot/creativePhase/generation/renderCreativeChecked", () => ({ renderCreativeChecked: vi.fn() }));

const { renderV2Creative } = await import("../renderV2Creative");
const { htmlToPng } = await import("../htmlToPng");
const { reviewAd, reviewBrief } = await import("../reviewAd");

const ad = { label: "Straight answers", hook: "Why is my CPA up?", design: { format: "chat_demo", render: "designed", picture: "A chat.", photo: null, ground: "#FFFFFF" } };
const run = () => renderV2Creative({ ad, brand: { name: "Blot" } });

describe("draw, look, redraw once", () => {
  beforeEach(() => { draws.length = 0; vi.mocked(htmlToPng).mockReset(); vi.mocked(reviewAd).mockReset(); });

  it("ships a clean layout the review passes, after one look", async () => {
    vi.mocked(htmlToPng).mockResolvedValue({ png: Buffer.from("a"), overflow: [] });
    vi.mocked(reviewAd).mockResolvedValue([]);
    await run();
    expect(draws).toEqual([[]]);
    expect(reviewAd).toHaveBeenCalledTimes(1);
  });

  it("redraws once with the review's fixes, looks at the redraw, and keeps the first when it is no better", async () => {
    vi.mocked(htmlToPng).mockResolvedValueOnce({ png: Buffer.from("first"), overflow: [] })
      .mockResolvedValueOnce({ png: Buffer.from("second"), overflow: [] });
    vi.mocked(reviewAd).mockResolvedValue(["the chat text is too small to read on a phone"]);
    const out = await run();
    expect(draws).toEqual([[], ["the chat text is too small to read on a phone"]]);
    expect(reviewAd).toHaveBeenCalledTimes(2);
    expect(String(vi.mocked(reviewAd).mock.calls[1][0].png)).toBe("second");
    // Harbor, dogfood 2026-10-26: the unseen redraw shipped worse. A tie keeps the first, said.
    expect(out.html).toBe("<html>1</html>");
    expect(out.overflow).toEqual(["the chat text is too small to read on a phone"]);
  });

  it("ships the review's redraw when its own look finds less wrong", async () => {
    vi.mocked(htmlToPng).mockResolvedValueOnce({ png: Buffer.from("first"), overflow: [] })
      .mockResolvedValueOnce({ png: Buffer.from("second"), overflow: [] });
    vi.mocked(reviewAd).mockResolvedValueOnce(["the bottom line overlaps the third card"]).mockResolvedValueOnce([]);
    const out = await run();
    expect(out.html).toBe("<html>2</html>");
    expect(out.overflow).toEqual([]);
  });

  it("sends measured faults straight back without a look, and keeps a clean first draw over a broken redraw", async () => {
    vi.mocked(htmlToPng).mockResolvedValueOnce({ png: Buffer.from("first"), overflow: ['"$79" runs outside its box'] })
      .mockResolvedValueOnce({ png: Buffer.from("second"), overflow: [] });
    vi.mocked(reviewAd).mockResolvedValue([]);
    const out = await run();
    expect(reviewAd).not.toHaveBeenCalled();
    expect(out.overflow).toEqual([]);

    draws.length = 0;
    vi.mocked(htmlToPng).mockReset();
    vi.mocked(htmlToPng).mockResolvedValueOnce({ png: Buffer.from("clean"), overflow: [] })
      .mockResolvedValueOnce({ png: Buffer.from("broken"), overflow: ["an image failed to load"] });
    vi.mocked(reviewAd).mockResolvedValue(["crowded"]);
    // The clean first ships over the broken redraw, and what the review saw on it is said.
    expect((await run()).overflow).toEqual(["crowded"]);
  });

  it("gives a layout that keeps breaking one more redraw, with every fault seen so far", async () => {
    vi.mocked(htmlToPng).mockResolvedValueOnce({ png: Buffer.from("1"), overflow: ['"One shoe." runs outside its box'] })
      .mockResolvedValueOnce({ png: Buffer.from("2"), overflow: ['"Weekend" runs outside its box'] })
      .mockResolvedValueOnce({ png: Buffer.from("3"), overflow: [] });
    const out = await run();
    expect(draws).toHaveLength(3);
    expect(draws[2]).toEqual(['"One shoe." runs outside its box', '"Weekend" runs outside its box']);
    expect(out.overflow).toEqual([]);
    expect(reviewAd).not.toHaveBeenCalled();
  });

  it("tells the reviewer what the ad was meant to be", () => {
    const brief = reviewBrief({ ad, brand: { name: "Blot" } });
    expect(brief).toContain('exactly: "Why is my CPA up?"');
    expect(brief).toContain("The ad argues: Straight answers.");
  });
});

describe("the photograph and the first layout are made at once", () => {
  const photoAd = { ...ad, design: { ...ad.design, render: "photo", photo: "A hand holding the cup." } };
  beforeEach(() => { draws.length = 0; vi.mocked(htmlToPng).mockReset(); vi.mocked(reviewAd).mockReset(); });

  it("starts the layout before the photograph is back", async () => {
    const { renderCreativeChecked } = await import("@/lib/ai/agents/blot/creativePhase/generation/renderCreativeChecked");
    let layoutsWhenPhotoLanded = null;
    vi.mocked(renderCreativeChecked).mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 5));
      layoutsWhenPhotoLanded = draws.length;
      return { ok: true, url: "https://fal/photo.png" };
    });
    vi.mocked(htmlToPng).mockResolvedValue({ png: Buffer.from("a"), overflow: [] });
    vi.mocked(reviewAd).mockResolvedValue([]);
    await renderV2Creative({ ad: photoAd, brand: { name: "UNREAL" } });
    expect(layoutsWhenPhotoLanded).toBe(1);
  });

  it("draws nothing when the photograph fails", async () => {
    const { renderCreativeChecked } = await import("@/lib/ai/agents/blot/creativePhase/generation/renderCreativeChecked");
    vi.mocked(renderCreativeChecked).mockResolvedValue({ ok: false, error: "nsfw" });
    const out = await renderV2Creative({ ad: photoAd, brand: { name: "UNREAL" } });
    expect(out.imageResult.ok).toBe(false);
    expect(htmlToPng).not.toHaveBeenCalled();
  });
});

describe("the render log says what each retry was for", () => {
  beforeEach(() => { draws.length = 0; vi.mocked(htmlToPng).mockReset(); vi.mocked(reviewAd).mockReset(); });

  it("records the review's redraw and a measured one", async () => {
    vi.mocked(htmlToPng).mockResolvedValueOnce({ png: Buffer.from("1"), overflow: [] })
      .mockResolvedValueOnce({ png: Buffer.from("2"), overflow: ['"5 STARS" runs outside its box'] })
      .mockResolvedValue({ png: Buffer.from("3"), overflow: [] });
    vi.mocked(reviewAd).mockResolvedValue(["the headline breaks one word onto its own line"]);
    const out = await run();
    expect(out.log.redraws[0]).toEqual({ by: "review", faults: ["the headline breaks one word onto its own line"] });
    expect(out.log.photo_s).toBeNull();
    // The redraw broke, so the first ships with what the review saw on it.
    expect(out.log.shipped_with).toEqual(["the headline breaks one word onto its own line"]);
  });

  it("records what a photo was redone for", async () => {
    const { renderCreativeChecked } = await import("@/lib/ai/agents/blot/creativePhase/generation/renderCreativeChecked");
    vi.mocked(renderCreativeChecked).mockResolvedValue({ ok: true, url: "https://fal/p.png", retried: true, rerolledFor: ["text_in_image"] });
    vi.mocked(htmlToPng).mockResolvedValue({ png: Buffer.from("a"), overflow: [] });
    vi.mocked(reviewAd).mockResolvedValue([]);
    const out = await renderV2Creative({ ad: { ...ad, design: { ...ad.design, render: "photo", photo: "A cup." } }, brand: { name: "UNREAL" } });
    expect(out.log.photo_redone_for).toEqual(["text_in_image"]);
    expect(out.log.redraws).toEqual([]);
  });
});
