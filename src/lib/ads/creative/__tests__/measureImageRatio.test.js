import { describe, it, expect, vi } from "vitest";
import { readImageSize } from "../readImageSize";
import { measureImageRatio, nearestDeliverableRatio } from "../measureImageRatio";

function pngHeader(width, height) {
  const b = new Uint8Array(24);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  const be32 = (i, v) => { b[i] = v >>> 24; b[i + 1] = (v >>> 16) & 0xff; b[i + 2] = (v >>> 8) & 0xff; b[i + 3] = v & 0xff; };
  be32(16, width);
  be32(20, height);
  return b;
}

function jpegHeader(width, height) {
  // SOI, one skippable APP0, then SOF0 carrying the dimensions.
  const b = new Uint8Array(24);
  b.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00], 0);
  b.set([0xff, 0xc0, 0x00, 0x11, 0x08], 8);
  b[13] = height >> 8; b[14] = height & 0xff;
  b[15] = width >> 8; b[16] = width & 0xff;
  return b;
}

describe("readImageSize", () => {
  it("reads PNG dimensions from the IHDR chunk", () => {
    expect(readImageSize(pngHeader(1104, 960))).toEqual({ width: 1104, height: 960 });
  });

  it("reads JPEG dimensions past a skippable marker", () => {
    expect(readImageSize(jpegHeader(1080, 1350))).toEqual({ width: 1080, height: 1350 });
  });

  it("reads GIF dimensions little-endian", () => {
    const b = new Uint8Array(16);
    b.set([0x47, 0x49, 0x46, 0x38, 0x39, 0x61], 0);
    b[6] = 0x00; b[7] = 0x04; // 1024
    b[8] = 0x00; b[9] = 0x04;
    expect(readImageSize(b)).toEqual({ width: 1024, height: 1024 });
  });

  it("returns null rather than guessing on an unknown format", () => {
    expect(readImageSize(new Uint8Array(32))).toBeNull();
  });

  it("returns null on a prefix truncated before the size fields", () => {
    expect(readImageSize(pngHeader(1024, 1024).slice(0, 18))).toBeNull();
  });
});

describe("nearestDeliverableRatio", () => {
  it("snaps the observed off-square drift back to square", () => {
    // The real defect: exact replication of a square reference returned this.
    expect(nearestDeliverableRatio(1104, 960)).toBe("1:1");
  });

  it("keeps a genuinely portrait reference portrait", () => {
    expect(nearestDeliverableRatio(1080, 1350)).toBe("4:5");
    expect(nearestDeliverableRatio(1080, 1920)).toBe("9:16");
  });

  it("keeps a landscape reference landscape", () => {
    expect(nearestDeliverableRatio(1920, 1080)).toBe("16:9");
  });

  it("treats inverse ratios as equally far from square", () => {
    expect(nearestDeliverableRatio(2000, 1000)).toBe("16:9");
    expect(nearestDeliverableRatio(1000, 2000)).toBe("9:16");
  });

  it("returns null on degenerate input", () => {
    expect(nearestDeliverableRatio(0, 100)).toBeNull();
  });
});

describe("measureImageRatio", () => {
  const okResponse = (bytes) => ({ ok: true, arrayBuffer: async () => bytes.buffer });

  it("measures the source and returns its deliverable ratio", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(okResponse(pngHeader(1080, 1350)));
    expect(await measureImageRatio("https://x/a.png", { fetchImpl })).toBe("4:5");
    expect(fetchImpl.mock.calls[0][1].headers.Range).toBe("bytes=0-65535");
  });

  it("returns null on a failed fetch so the caller omits the ratio", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: false });
    expect(await measureImageRatio("https://x/a.png", { fetchImpl })).toBeNull();
  });

  it("returns null rather than throwing when the fetch rejects", async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new Error("network"));
    expect(await measureImageRatio("https://x/a.png", { fetchImpl })).toBeNull();
  });

  it("returns null without a request when there is no url", async () => {
    const fetchImpl = vi.fn();
    expect(await measureImageRatio(null, { fetchImpl })).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
