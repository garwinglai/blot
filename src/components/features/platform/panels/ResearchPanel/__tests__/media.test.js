import { describe, it, expect } from "vitest";
import { mediaProxy, srcForStage } from "../media";

describe("mediaProxy", () => {
  it("routes Meta CDN hosts (and subdomains) through our proxy", () => {
    for (const url of [
      "https://scontent-sjc3-1.cdninstagram.com/v/t51.jpg?x=1",
      "https://instagram.fsnc1-1.fna.fbcdn.net/v/t51.jpg",
      "https://cdninstagram.com/x.jpg",
    ]) {
      expect(mediaProxy(url)).toBe(`/api/research/image?url=${encodeURIComponent(url)}`);
    }
  });

  it("passes non-Meta urls through untouched (our own signed urls, etc.)", () => {
    const supa = "https://abc.supabase.co/storage/v1/object/sign/assets/x.jpg?token=y";
    expect(mediaProxy(supa)).toBe(supa);
    expect(mediaProxy("https://fal.media/files/x.png")).toBe("https://fal.media/files/x.png");
  });

  it("does not let look-alike hosts spoof the allowlist", () => {
    expect(mediaProxy("https://notcdninstagram.com/x.jpg")).toBe("https://notcdninstagram.com/x.jpg");
    expect(mediaProxy("https://evil.com/cdninstagram.com.jpg")).toBe("https://evil.com/cdninstagram.com.jpg");
  });

  it("handles falsy / malformed urls without throwing", () => {
    expect(mediaProxy(null)).toBe(null);
    expect(mediaProxy("")).toBe("");
    expect(mediaProxy("not a url")).toBe("not a url");
  });
});

describe("srcForStage", () => {
  const meta = "https://scontent.cdninstagram.com/v/x.jpg";

  it("stage 0 serves the direct url (no egress on us)", () => {
    expect(srcForStage(meta, 0)).toBe(meta);
  });

  it("stage 1 escalates to the proxy (only blocked browsers reach here)", () => {
    expect(srcForStage(meta, 1)).toBe(`/api/research/image?url=${encodeURIComponent(meta)}`);
  });

  it("stage 2 gives up so the caller can show its own fallback", () => {
    expect(srcForStage(meta, 2)).toBe(null);
  });

  it("returns null when there is no url at any stage", () => {
    expect(srcForStage(null, 0)).toBe(null);
    expect(srcForStage(undefined, 1)).toBe(null);
  });
});
