import { describe, it, expect } from "vitest";
import { mediaKindOf, filterByMedia, mediaCounts, mediaFilterToApi } from "../mediaKind";

const video = { id: "v", creative_video_url: "https://cdn/v.mp4", creative_image_url: "https://cdn/p.jpg" };
const still = { id: "s", creative_video_url: null, creative_image_url: "https://cdn/i.jpg" };

describe("mediaKindOf", () => {
  it("classifies on the attached video, not on display_format", () => {
    // A third of a real page comes back as DCO/DPA, which are delivery formats.
    // Bucketing on them would put video ads in the static pile.
    expect(mediaKindOf({ ...video, display_format: "DCO" })).toBe("video");
    expect(mediaKindOf({ ...still, display_format: "DCO" })).toBe("static");
  });

  it("treats a video's poster image as video, not static", () => {
    expect(mediaKindOf(video)).toBe("video");
  });

  it("defaults to static for junk input", () => {
    expect(mediaKindOf(null)).toBe("static");
    expect(mediaKindOf({})).toBe("static");
  });
});

describe("filterByMedia", () => {
  it("narrows to one kind and passes everything through for all/unknown", () => {
    const ads = [video, still];
    expect(filterByMedia(ads, "video")).toEqual([video]);
    expect(filterByMedia(ads, "static")).toEqual([still]);
    expect(filterByMedia(ads, "all")).toEqual(ads);
    expect(filterByMedia(ads, "meme")).toEqual(ads); // no local meme signal exists
    expect(filterByMedia(null, "video")).toEqual([]);
  });
});

describe("mediaCounts", () => {
  it("counts each bucket so the chips can show them", () => {
    expect(mediaCounts([video, still, still])).toEqual({ all: 3, video: 1, static: 2 });
    expect(mediaCounts([])).toEqual({ all: 0, video: 0, static: 0 });
  });
});

describe("mediaFilterToApi", () => {
  it("maps the panel filter onto Meta's media_type", () => {
    expect(mediaFilterToApi("video")).toBe("VIDEO");
    // Statics must include memes, or a meme-heavy niche looks empty.
    expect(mediaFilterToApi("static")).toBe("IMAGE_AND_MEME");
    expect(mediaFilterToApi("all")).toBe("ALL");
  });
});
