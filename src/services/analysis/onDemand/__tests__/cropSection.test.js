import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * ⚠️ THIS ARITHMETIC IS WHAT MAKES A FINDING POINT AT THE RIGHT PLACE. "Section 3" is not a label,
 * it is (3-1) x sectionHeight pixels down the stored render — the same multiplication the tiler did
 * when it produced the image the model read. Get it wrong by one section and the crop shows a
 * different part of the page with total confidence, which is worse than showing no picture at all.
 *
 * sharp is mocked because none of that is sharp's arithmetic: what is under test is which rectangle
 * gets asked for, and whether the out-of-range cases refuse rather than clamp.
 */

const extract = vi.fn();
const sharpFactory = vi.fn(() => ({
  metadata: async () => ({ width: 640, height: 8000 }),
  extract: (box) => { extract(box); return { jpeg: () => ({ toBuffer: async () => Buffer.from([7]) }) }; },
}));

vi.mock("@/services/assets/loadSharp", () => ({ loadSharp: async () => sharpFactory }));

const { cropSection } = await import("../imageBytes");

const bytes = Buffer.from([1, 2, 3]);
/** A phone render: 8000px tall, 1344px to a screen — just under six full sections. */
const geo = { sectionHeight: 1344, height: 8000 };

beforeEach(() => extract.mockReset());

describe("the crop is the section the model was shown", () => {
  it("starts section 1 at the very top, because that is what a visitor sees first", async () => {
    await cropSection(bytes, { ...geo, section: 1 });
    expect(extract).toHaveBeenCalledWith({ left: 0, top: 0, width: 640, height: 1344 });
  });

  it("counts sections from one, not zero", async () => {
    await cropSection(bytes, { ...geo, section: 3 });
    expect(extract).toHaveBeenCalledWith({ left: 0, top: 2688, width: 640, height: 1344 });
  });

  /** The last screen of a page is almost never a whole one. */
  it("stops the final section at the bottom of the image rather than past it", async () => {
    const crop = await cropSection(bytes, { ...geo, section: 6 });
    expect(extract).toHaveBeenCalledWith({ left: 0, top: 6720, width: 640, height: 1280 });
    expect(crop.height).toBe(1280);
  });

  it("reports where the screen sits down the page, for a see-it-in-context link", async () => {
    expect((await cropSection(bytes, { ...geo, section: 4 })).top).toBe(4032);
  });

  /**
   * ⚠️ REFUSE, NEVER CLAMP. A capture cut at the runaway guard, or a section number the model
   * overshot, would otherwise return the bottom of the page labelled as section 12 — a picture that
   * disagrees with the finding beside it, which is the one failure a crop must not have.
   */
  it("gives nothing back when the section starts past the end of the picture", async () => {
    expect(await cropSection(bytes, { ...geo, section: 7 })).toBe(null);
    expect(extract).not.toHaveBeenCalled();
  });

  /** A whole-page finding carries section 0. There is no one screen to show for it. */
  it("gives nothing back for a finding that is about the whole page", async () => {
    expect(await cropSection(bytes, { ...geo, section: 0 })).toBe(null);
  });

  it("gives nothing back rather than guessing when the geometry is missing", async () => {
    expect(await cropSection(bytes, { section: 2, sectionHeight: 0, height: 8000 })).toBe(null);
    expect(await cropSection(null, { ...geo, section: 2 })).toBe(null);
  });
});
