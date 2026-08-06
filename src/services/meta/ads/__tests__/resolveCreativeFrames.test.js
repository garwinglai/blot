import { describe, it, expect, vi, beforeEach } from "vitest";

const { getCreative, getImagesByHashes } = vi.hoisted(() => ({
  getCreative: vi.fn(),
  getImagesByHashes: vi.fn(),
}));
vi.mock("../read", () => ({ getCreative, getImagesByHashes }));

import { resolveCreativeFrames } from "../resolveCreativeFrames";

const TOKEN = "tok";
const AD = { creativeId: "cr_1", accountId: "act_1" };

describe("resolveCreativeFrames", () => {
  beforeEach(() => {
    getCreative.mockReset();
    getImagesByHashes.mockReset();
  });

  it("returns every card of a true carousel", async () => {
    getCreative.mockResolvedValue({
      objectStorySpec: {
        link_data: {
          child_attachments: [
            { picture: "https://cdn/a.jpg?sig=1" },
            { picture: "https://cdn/b.jpg?sig=1" },
            { picture: "https://cdn/c.jpg?sig=1" },
          ],
        },
      },
    });
    const out = await resolveCreativeFrames(TOKEN, AD);
    expect(out.frames).toEqual(["https://cdn/a.jpg?sig=1", "https://cdn/b.jpg?sig=1", "https://cdn/c.jpg?sig=1"]);
  });

  it("treats a flexible creative's rotated assets as ONE image, not a carousel", async () => {
    // Same image under different signed URLs — identity is the CDN path.
    getCreative.mockResolvedValue({
      objectStorySpec: { link_data: { child_attachments: [{ picture: "https://cdn/a.jpg?sig=1" }, { picture: "https://cdn/a.jpg?sig=2" }] } },
      imageUrl: "https://cdn/a.jpg?sig=3",
    });
    const out = await resolveCreativeFrames(TOKEN, AD);
    expect(out.frames).toHaveLength(1);
  });

  it("resolves a hash-only creative through the account image library", async () => {
    getCreative.mockResolvedValue({ imageHash: "h1" });
    getImagesByHashes.mockResolvedValue({ h1: "https://cdn/from-hash.jpg" });
    const out = await resolveCreativeFrames(TOKEN, AD);
    expect(getImagesByHashes).toHaveBeenCalledWith(TOKEN, "act_1", ["h1"]);
    expect(out.frames).toEqual(["https://cdn/from-hash.jpg"]);
  });

  it("caps frames at the requested maximum", async () => {
    getCreative.mockResolvedValue({
      objectStorySpec: {
        link_data: { child_attachments: [1, 2, 3, 4, 5].map((n) => ({ picture: `https://cdn/${n}.jpg` })) },
      },
    });
    const out = await resolveCreativeFrames(TOKEN, AD, { maxFrames: 2 });
    expect(out.frames).toHaveLength(2);
  });

  it("uses a creative the caller already resolved instead of refetching it", async () => {
    const out = await resolveCreativeFrames(TOKEN, AD, { creative: { imageUrl: "https://cdn/known.jpg", headline: "Known" } });
    expect(getCreative).not.toHaveBeenCalled();
    expect(out.frames).toEqual(["https://cdn/known.jpg"]);
  });

  it("returns null rather than throwing when the creative can't be read", async () => {
    getCreative.mockRejectedValue(new Error("meta down"));
    expect(await resolveCreativeFrames(TOKEN, AD)).toBeNull();
    expect(await resolveCreativeFrames(TOKEN, { accountId: "act_1" })).toBeNull();
  });

  it("hands back a video's poster separately, never mixed into frames", async () => {
    // Verified live: this account's ads are VIDEO, so frames is legitimately empty and
    // the thumbnail is the only thing a reader can look at. It must stay labelled apart
    // so nothing claims to have watched the video.
    getCreative.mockResolvedValue({ videoId: "982731951420026", thumbnailUrl: "https://cdn/poster.jpg", headline: "A pee pad your floor won't regret" });
    const out = await resolveCreativeFrames(TOKEN, AD);
    expect(out.frames).toEqual([]);
    expect(out.videoId).toBe("982731951420026");
    expect(out.thumbnailUrl).toBe("https://cdn/poster.jpg");
  });

  it("carries the real copy back alongside the frames", async () => {
    getCreative.mockResolvedValue({ headline: "Ten seconds", body: "Body copy", callToActionDisplay: "Shop now", linkUrl: "https://shop.example/p", imageUrl: "https://cdn/a.jpg" });
    const out = await resolveCreativeFrames(TOKEN, AD);
    expect(out).toMatchObject({ headline: "Ten seconds", body: "Body copy", cta: "Shop now", linkUrl: "https://shop.example/p" });
  });
});
