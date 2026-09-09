import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * editImage is the single funnel every image-to-image generation goes through
 * (chat tools, campaign builds, canvas edits, replications). The SVG-logo
 * outage was invisible above this layer, so the guard belongs here and these
 * are its regression tests.
 */

const { mockRunFalOp, mockPrepare } = vi.hoisted(() => ({
  mockRunFalOp: vi.fn(),
  mockPrepare: vi.fn(),
}));
vi.mock("../run", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, runFalOp: mockRunFalOp };
});
vi.mock("../rasterizeForModel", () => ({ prepareImageUrlsForModel: mockPrepare }));

import { editImage } from "../editImage";

const OK_RESPONSE = { ok: true, data: { images: [{ url: "https://fal/out.png", width: 1024, height: 1280 }] } };

beforeEach(() => {
  mockRunFalOp.mockReset().mockResolvedValue(OK_RESPONSE);
  mockPrepare.mockReset().mockImplementation(async (urls) => ({ urls, dropped: [] }));
});

describe("editImage — undecodable inputs", () => {
  it("sends the PREPARED urls to fal, not the raw ones", async () => {
    mockPrepare.mockResolvedValue({
      urls: ["https://x/ref.webp", "data:image/png;base64,AAAA"],
      dropped: [],
    });

    const r = await editImage({
      imageUrls: ["https://x/ref.webp", "https://x/logo.svg"],
      instruction: "replicate this",
    });

    expect(r.ok).toBe(true);
    const input = mockRunFalOp.mock.calls[0][0].input;
    expect(input.image_urls).toEqual(["https://x/ref.webp", "data:image/png;base64,AAAA"]);
    // The raw .svg must never reach fal — that is the whole bug.
    expect(input.image_urls.some((u) => u.endsWith(".svg"))).toBe(false);
  });

  it("still generates from the readable images when one is dropped", async () => {
    mockPrepare.mockResolvedValue({
      urls: ["https://x/product.jpg"],
      dropped: ["https://x/logo.svg"],
    });

    const r = await editImage({ imageUrls: ["https://x/product.jpg", "https://x/logo.svg"], instruction: "make an ad" });

    expect(r.ok).toBe(true);
    expect(mockRunFalOp).toHaveBeenCalledOnce();
    expect(mockRunFalOp.mock.calls[0][0].input.image_urls).toEqual(["https://x/product.jpg"]);
  });

  it("fails with a readable message — and spends nothing — when every image is unreadable", async () => {
    mockPrepare.mockResolvedValue({ urls: [], dropped: ["https://x/logo.svg"] });

    const r = await editImage({ imageUrls: ["https://x/logo.svg"], instruction: "make an ad" });

    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/couldn't read/i);
    expect(mockRunFalOp).not.toHaveBeenCalled(); // no credit reserved, no fal call
  });

  it("keeps rejecting an empty image list before it prepares anything", async () => {
    const r = await editImage({ imageUrls: [], instruction: "make an ad" });
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/no source image/i);
    expect(mockPrepare).not.toHaveBeenCalled();
  });

  it("still rejects a missing instruction", async () => {
    const r = await editImage({ imageUrls: ["https://x/a.jpg"], instruction: "   " });
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/no edit instruction/i);
  });
});
