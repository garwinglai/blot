import { describe, it, expect } from "vitest";
import { sniffImageMime } from "../sniffImageMime";

const bytes = (head) => {
  const b = new Uint8Array(16);
  b.set(head, 0);
  return b;
};

const JPEG = bytes([0xff, 0xd8, 0xff, 0xe0]);
const PNG = bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const GIF = bytes([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]);
const WEBP = bytes([0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]);

describe("sniffImageMime", () => {
  it("reads each type the chat models accept", () => {
    expect(sniffImageMime(JPEG)).toBe("image/jpeg");
    expect(sniffImageMime(PNG)).toBe("image/png");
    expect(sniffImageMime(GIF)).toBe("image/gif");
    expect(sniffImageMime(WEBP)).toBe("image/webp");
  });

  it("ignores what the filename claims — a .png path serving JPEG bytes is JPEG", () => {
    // The exact Meta CDN case that 400d the turn.
    expect(sniffImageMime(Buffer.from(JPEG))).toBe("image/jpeg");
  });

  it("returns null rather than guessing on an unknown or truncated file", () => {
    expect(sniffImageMime(bytes([0x00, 0x01, 0x02, 0x03]))).toBeNull();
    expect(sniffImageMime(new Uint8Array([0xff, 0xd8, 0xff]))).toBeNull();
    expect(sniffImageMime(null)).toBeNull();
  });

  it("does not mistake a non-WebP RIFF container for an image", () => {
    const wav = bytes([0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x41, 0x56, 0x45]);
    expect(sniffImageMime(wav)).toBeNull();
  });
});
