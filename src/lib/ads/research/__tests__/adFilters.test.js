import { describe, it, expect, vi, afterEach } from "vitest";
import {
  formatOf, filterAds, formatCounts, formatToApiMedia, daysRunning,
} from "../adFilters";

const daysAgo = (n) => new Date(Date.now() - n * 86_400_000).toISOString();

const video = { id: "v", media_type: "video", creative_video_url: "https://x/v.mp4" };
const image = { id: "i", media_type: "image" };
const carousel = { id: "c", media_type: "carousel" };

afterEach(() => vi.useRealTimers());

describe("formatOf", () => {
  it("reads the format the assets declared", () => {
    expect(formatOf(video)).toBe("video");
    expect(formatOf(image)).toBe("image");
    expect(formatOf(carousel)).toBe("carousel");
  });

  /**
   * ⚠️ DCO AND DPA ARE DELIVERY FORMATS, NOT MEDIA TYPES. A third of a real page
   * comes back carrying one, and bucketing on `display_format` puts plenty of
   * video ads in the static pile — a wrong read of how a competitor buys.
   */
  it("ignores display_format entirely", () => {
    expect(formatOf({ ...video, display_format: "DCO" })).toBe("video");
    expect(formatOf({ ...image, display_format: "DPA" })).toBe("image");
  });

  /**
   * ⚠️ A ROW PERSISTED BEFORE `media_type` EXISTED MUST NOT LAND IN "IMAGE" BY
   * DEFAULT. Restoring an old conversation would otherwise file every one of its
   * videos as a static, which is the exact mistake this module exists to avoid.
   */
  it("falls back to the attached video for rows older than the field", () => {
    expect(formatOf({ creative_video_url: "https://x/v.mp4" })).toBe("video");
    expect(formatOf({})).toBe("image");
    expect(formatOf(null)).toBe("image");
  });
});

describe("filterAds", () => {
  const ads = [video, image, carousel];

  it("narrows to one format and passes everything through on 'all'", () => {
    expect(filterAds(ads, { format: "carousel" })).toEqual([carousel]);
    expect(filterAds(ads, { format: "all" })).toEqual(ads);
  });

  /** A stale or unknown value must never silently empty the grid. */
  it("passes an unknown filter through untouched", () => {
    expect(filterAds(ads, { format: "meme" })).toEqual(ads);
    expect(filterAds(ads, { maxDays: "banana" })).toEqual(ads);
    expect(filterAds(null)).toEqual([]);
  });

  it("keeps only ads under the day ceiling", () => {
    const fresh = { id: "a", ad_delivery_start_time: daysAgo(10) };
    const old = { id: "b", ad_delivery_start_time: daysAgo(200) };
    expect(filterAds([fresh, old], { maxDays: "30" })).toEqual([fresh]);
    expect(filterAds([fresh, old], { maxDays: "any" })).toEqual([fresh, old]);
  });

  /**
   * ⚠️ AN UNDATED AD CANNOT SATISFY "UNDER 30 DAYS". Meta omits the start date on
   * some ads, and passing them through would put ads of unknown age inside a
   * filter whose whole claim is about age.
   */
  it("drops undated ads from a runtime filter, but not from 'any'", () => {
    const undated = { id: "u" };
    expect(filterAds([undated], { maxDays: "30" })).toEqual([]);
    expect(filterAds([undated], { maxDays: "any" })).toEqual([undated]);
  });

  it("applies format and runtime together", () => {
    const freshVideo = { ...video, ad_delivery_start_time: daysAgo(5) };
    const oldVideo = { id: "v2", media_type: "video", ad_delivery_start_time: daysAgo(400) };
    expect(filterAds([freshVideo, oldVideo, image], { format: "video", maxDays: "60" }))
      .toEqual([freshVideo]);
  });
});

describe("daysRunning", () => {
  it("counts whole days since the start date", () => {
    expect(daysRunning({ ad_delivery_start_time: daysAgo(3) })).toBe(3);
    expect(daysRunning({})).toBeNull();
    expect(daysRunning({ ad_delivery_start_time: "not a date" })).toBeNull();
  });
});

describe("formatCounts", () => {
  it("sizes every bucket, including the empty ones", () => {
    expect(formatCounts([video, image, image, carousel]))
      .toEqual({ all: 4, image: 2, video: 1, carousel: 1 });
    expect(formatCounts([])).toEqual({ all: 0, image: 0, video: 0, carousel: 0 });
  });
});

describe("formatToApiMedia", () => {
  /**
   * ⚠️ CAROUSEL IS NOT A META BUCKET. Its media_type offers ALL / VIDEO / MEME /
   * IMAGE_AND_MEME, so asking for a carousel page means asking for nothing —
   * paging must fall back to the unfiltered search rather than send a value the
   * provider ignores while the panel claims the grid was narrowed.
   */
  it("maps carousel to the unfiltered search", () => {
    expect(formatToApiMedia("carousel")).toBe("ALL");
    expect(formatToApiMedia("all")).toBe("ALL");
  });

  /** IMAGE is a black hole at Meta — IMAGE_AND_MEME is the statics bucket. */
  it("maps the two formats Meta really filters", () => {
    expect(formatToApiMedia("video")).toBe("VIDEO");
    expect(formatToApiMedia("image")).toBe("IMAGE_AND_MEME");
  });
});
