import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * Regression guard for the whole-account outage of 2026-09-07/08: an SVG logo in
 * `image_urls` made fal 422 the ENTIRE generation with an error that named the
 * prompt and never mentioned the file. Verified against nano-banana-pro/edit —
 * the .webp reference and .jpg product each rendered fine on their own; the
 * .svg logo alone failed in 732ms.
 */

const { mockSharp, mockLoadSharp } = vi.hoisted(() => {
  const mockSharp = vi.fn();
  return { mockSharp, mockLoadSharp: vi.fn(async () => mockSharp) };
});
vi.mock("@/services/assets/loadSharp", () => ({ loadSharp: mockLoadSharp }));

import {
  extensionOf,
  isVectorUrl,
  rasterizeVectorUrl,
  prepareImageUrlsForModel,
} from "../rasterizeForModel";

const SIGNED_SVG =
  "https://x.supabase.co/storage/v1/object/sign/assets/u/ALO_logo.svg?token=abc.def.ghi";
const SIGNED_JPG =
  "https://x.supabase.co/storage/v1/object/sign/assets/u/Product.jpg?token=abc.def.ghi";

/** A sharp() stub whose chain resolves to `buffer`. */
function sharpReturning(buffer) {
  const chain = {
    resize: () => chain,
    png: () => chain,
    toBuffer: async () => buffer,
  };
  return () => chain;
}

beforeEach(() => {
  mockSharp.mockReset();
  mockLoadSharp.mockReset().mockResolvedValue(mockSharp);
});

describe("extensionOf", () => {
  it("ignores a signed-URL query string", () => {
    expect(extensionOf(SIGNED_SVG)).toBe(".svg");
    expect(extensionOf(SIGNED_JPG)).toBe(".jpg");
  });

  it("returns '' when there is no extension", () => {
    expect(extensionOf("https://x.co/files/abcdef")).toBe("");
    expect(extensionOf("")).toBe("");
    expect(extensionOf(null)).toBe("");
  });

  it("does not mistake a dot in a directory for an extension", () => {
    expect(extensionOf("https://x.co/v1.2/image")).toBe("");
  });
});

describe("isVectorUrl", () => {
  it("flags svg regardless of the query string", () => {
    expect(isVectorUrl(SIGNED_SVG)).toBe(true);
    expect(isVectorUrl("https://x.co/a.svgz")).toBe(true);
    expect(isVectorUrl("https://x.co/A.SVG")).toBe(true);
  });

  it("leaves every raster format alone", () => {
    for (const u of ["a.jpg", "a.jpeg", "a.png", "a.webp", "a.gif"]) {
      expect(isVectorUrl(`https://x.co/${u}`)).toBe(false);
    }
    expect(isVectorUrl(SIGNED_JPG)).toBe(false);
  });

  it("flags an svg data URI but not a png one", () => {
    expect(isVectorUrl("data:image/svg+xml;base64,PHN2Zz4=")).toBe(true);
    expect(isVectorUrl("data:image/png;base64,iVBORw0KGgo=")).toBe(false);
  });
});

describe("rasterizeVectorUrl", () => {
  it("returns a png data URI built from the fetched bytes", async () => {
    mockSharp.mockImplementation(sharpReturning(Buffer.from("PNGDATA")));
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      arrayBuffer: async () => new TextEncoder().encode("<svg/>").buffer,
    }));

    const out = await rasterizeVectorUrl(SIGNED_SVG, { fetchImpl });

    expect(out).toBe(`data:image/png;base64,${Buffer.from("PNGDATA").toString("base64")}`);
    expect(fetchImpl).toHaveBeenCalledOnce();
  });

  it("returns null on a non-200 rather than throwing", async () => {
    const fetchImpl = vi.fn(async () => ({ ok: false, status: 403 }));
    expect(await rasterizeVectorUrl(SIGNED_SVG, { fetchImpl })).toBeNull();
  });

  it("returns null when sharp is unavailable on this deployment", async () => {
    mockLoadSharp.mockResolvedValue(null);
    const fetchImpl = vi.fn();
    expect(await rasterizeVectorUrl(SIGNED_SVG, { fetchImpl })).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("returns null when the render throws", async () => {
    mockSharp.mockImplementation(() => {
      throw new Error("unsupported image format");
    });
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      arrayBuffer: async () => new TextEncoder().encode("<svg/>").buffer,
    }));
    expect(await rasterizeVectorUrl(SIGNED_SVG, { fetchImpl })).toBeNull();
  });
});

describe("prepareImageUrlsForModel", () => {
  it("passes an all-raster list through WITHOUT fetching anything", async () => {
    const fetchImpl = vi.fn();
    const urls = [SIGNED_JPG, "https://x.co/b.webp", "https://x.co/c.png"];

    const out = await prepareImageUrlsForModel(urls, { fetchImpl });

    expect(out.urls).toEqual(urls);
    expect(out.dropped).toEqual([]);
    // The common path must stay free — no network, no sharp.
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(mockLoadSharp).not.toHaveBeenCalled();
  });

  it("converts the svg IN PLACE so positional instructions still line up", async () => {
    mockSharp.mockImplementation(sharpReturning(Buffer.from("PNG")));
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      arrayBuffer: async () => new TextEncoder().encode("<svg/>").buffer,
    }));

    // [reference, product, logo] — the exact shape replicate_ad sends.
    const out = await prepareImageUrlsForModel(
      ["https://x.co/ref.webp", SIGNED_JPG, SIGNED_SVG],
      { fetchImpl },
    );

    expect(out.urls).toHaveLength(3);
    expect(out.urls[0]).toBe("https://x.co/ref.webp");
    expect(out.urls[1]).toBe(SIGNED_JPG);
    expect(out.urls[2]).toMatch(/^data:image\/png;base64,/);
    expect(out.dropped).toEqual([]);
  });

  it("reports an unrenderable image as dropped instead of failing the batch", async () => {
    const fetchImpl = vi.fn(async () => ({ ok: false, status: 404 }));

    const out = await prepareImageUrlsForModel([SIGNED_JPG, SIGNED_SVG], { fetchImpl });

    expect(out.urls).toEqual([SIGNED_JPG]);
    expect(out.dropped).toEqual([SIGNED_SVG]);
  });
});
